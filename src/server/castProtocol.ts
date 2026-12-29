// Zero-dependency Google Cast v2 (CASTV2_1_0) TLS + protobuf wire client.
// Implements the 7-field extensions.api.cast_channel.CastMessage protobuf schema
// and DashCast (appId 84912283) receiver control directly over Node.js native tls.

import tls from 'tls';

export const DASHCAST_APP_ID = '84912283';
const NS_CONNECTION = 'urn:x-cast:com.google.cast.tp.connection';
const NS_HEARTBEAT = 'urn:x-cast:com.google.cast.tp.heartbeat';
const NS_RECEIVER = 'urn:x-cast:com.google.cast.receiver';
const NS_DASHCAST = 'urn:x-cast:com.madmod.dashcast';
const MAX_FRAME_BYTES = 1024 * 1024; // 1 MB safety cap per Cast frame

export interface CastMessage {
  protocolVersion: number;
  sourceId: string;
  destinationId: string;
  namespace: string;
  payloadType: 0 | 1;
  payloadUtf8?: string;
  payloadBinary?: Buffer;
}

export interface CastApplicationSession {
  appId?: string;
  displayName?: string;
  statusText?: string;
  sessionId?: string;
  transportId?: string;
  isIdleScreen?: boolean;
}

export interface CastReceiverStatusPayload {
  applications?: CastApplicationSession[];
}

function encodeVarint(value: number): Buffer {
  const bytes: number[] = [];
  let v = value >>> 0;
  while (v >= 0x80) {
    bytes.push((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  bytes.push(v);
  return Buffer.from(bytes);
}

function decodeVarint(buf: Buffer, offset: number): { value: number; nextOffset: number } {
  let result = 0;
  let shift = 0;
  let pos = offset;
  while (pos < buf.length) {
    const byte = buf[pos++];
    result |= (byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) {
      return { value: result >>> 0, nextOffset: pos };
    }
    shift += 7;
    if (shift > 35) {
      throw new Error('Malformed protobuf varint');
    }
  }
  throw new Error('Truncated protobuf varint');
}

function encodeLengthDelimitedField(tagByte: number, content: Buffer): Buffer {
  return Buffer.concat([Buffer.from([tagByte]), encodeVarint(content.length), content]);
}

export function encodeCastMessage(msg: CastMessage): Buffer {
  const parts: Buffer[] = [
    Buffer.from([0x08]),
    encodeVarint(msg.protocolVersion),
    encodeLengthDelimitedField(0x12, Buffer.from(msg.sourceId, 'utf8')),
    encodeLengthDelimitedField(0x1a, Buffer.from(msg.destinationId, 'utf8')),
    encodeLengthDelimitedField(0x22, Buffer.from(msg.namespace, 'utf8')),
    Buffer.from([0x28]),
    encodeVarint(msg.payloadType),
  ];

  if (msg.payloadType === 0 && msg.payloadUtf8 !== undefined) {
    parts.push(encodeLengthDelimitedField(0x32, Buffer.from(msg.payloadUtf8, 'utf8')));
  } else if (msg.payloadType === 1 && msg.payloadBinary !== undefined) {
    parts.push(encodeLengthDelimitedField(0x3a, msg.payloadBinary));
  }

  return Buffer.concat(parts);
}

export function decodeCastMessage(buf: Buffer): CastMessage {
  let pos = 0;
  let protocolVersion = 0;
  let sourceId = '';
  let destinationId = '';
  let namespace = '';
  let payloadType: 0 | 1 = 0;
  let payloadUtf8: string | undefined;
  let payloadBinary: Buffer | undefined;

  while (pos < buf.length) {
    const key = decodeVarint(buf, pos);
    pos = key.nextOffset;
    const fieldNumber = key.value >>> 3;
    const wireType = key.value & 0x07;

    if (wireType === 0) {
      const val = decodeVarint(buf, pos);
      pos = val.nextOffset;
      if (fieldNumber === 1) protocolVersion = val.value;
      else if (fieldNumber === 5) payloadType = val.value === 1 ? 1 : 0;
    } else if (wireType === 2) {
      const len = decodeVarint(buf, pos);
      pos = len.nextOffset;
      if (pos + len.value > buf.length) {
        throw new Error('Truncated protobuf length-delimited field');
      }
      const slice = buf.subarray(pos, pos + len.value);
      pos += len.value;
      if (fieldNumber === 2) sourceId = slice.toString('utf8');
      else if (fieldNumber === 3) destinationId = slice.toString('utf8');
      else if (fieldNumber === 4) namespace = slice.toString('utf8');
      else if (fieldNumber === 6) payloadUtf8 = slice.toString('utf8');
      else if (fieldNumber === 7) payloadBinary = Buffer.from(slice);
    } else if (wireType === 5) {
      pos += 4;
    } else if (wireType === 1) {
      pos += 8;
    } else {
      throw new Error(`Unsupported protobuf wire type: ${wireType}`);
    }
  }

  return {
    protocolVersion,
    sourceId,
    destinationId,
    namespace,
    payloadType,
    payloadUtf8,
    payloadBinary,
  };
}

export class CastV2Connection {
  private socket: tls.TLSSocket;
  private rxBuffer: Buffer = Buffer.alloc(0);
  private nextRequestId = 1;
  private pending = new Map<
    number,
    {
      resolve: (payload: Record<string, unknown>) => void;
      reject: (err: Error) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  private closed = false;

  private constructor(socket: tls.TLSSocket) {
    this.socket = socket;

    this.socket.on('data', (chunk: Buffer) => {
      this.handleChunk(chunk);
    });

    this.socket.on('error', (err: Error) => {
      this.failAllPending(err);
    });

    this.socket.on('close', () => {
      this.closed = true;
      this.failAllPending(new Error('Cast device closed the connection.'));
    });
  }

  static connect(host: string, port: number, timeoutMs: number): Promise<CastV2Connection> {
    return new Promise((resolve, reject) => {
      let settled = false;
      const socket = tls.connect({
        host,
        port,
        rejectUnauthorized: false,
      });

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        socket.destroy();
        reject(new Error(`Timed out connecting to ${host}:${port}`));
      }, timeoutMs);

      socket.once('secureConnect', () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          socket.setNoDelay(true);
        } catch {
          // ignore
        }
        const conn = new CastV2Connection(socket);
        conn.sendJson('sender-0', 'receiver-0', NS_CONNECTION, { type: 'CONNECT' });
        resolve(conn);
      });

      socket.once('error', (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        socket.destroy();
        reject(err);
      });
    });
  }

  private failAllPending(err: Error): void {
    for (const [reqId, entry] of this.pending.entries()) {
      clearTimeout(entry.timer);
      entry.reject(err);
      this.pending.delete(reqId);
    }
  }

  private handleChunk(chunk: Buffer): void {
    this.rxBuffer = Buffer.concat([this.rxBuffer, chunk]);

    while (this.rxBuffer.length >= 4) {
      const frameLen = this.rxBuffer.readUInt32BE(0);
      if (frameLen <= 0 || frameLen > MAX_FRAME_BYTES) {
        this.close();
        this.failAllPending(new Error('Received invalid Cast frame size.'));
        return;
      }
      if (this.rxBuffer.length < 4 + frameLen) {
        return;
      }

      const frameBytes = this.rxBuffer.subarray(4, 4 + frameLen);
      this.rxBuffer = this.rxBuffer.subarray(4 + frameLen);

      let msg: CastMessage;
      try {
        msg = decodeCastMessage(frameBytes);
      } catch {
        continue;
      }

      if (msg.payloadType !== 0 || !msg.payloadUtf8) continue;

      let json: Record<string, unknown>;
      try {
        json = JSON.parse(msg.payloadUtf8) as Record<string, unknown>;
      } catch {
        continue;
      }

      if (msg.namespace === NS_HEARTBEAT && json.type === 'PING') {
        this.sendJson('sender-0', 'receiver-0', NS_HEARTBEAT, { type: 'PONG' });
        continue;
      }

      const reqId = typeof json.requestId === 'number' ? json.requestId : null;
      if (reqId !== null && this.pending.has(reqId)) {
        const entry = this.pending.get(reqId)!;
        clearTimeout(entry.timer);
        this.pending.delete(reqId);
        if (json.type === 'LAUNCH_ERROR' || json.type === 'INVALID_REQUEST') {
          const reason = typeof json.reason === 'string' ? json.reason : String(json.type);
          entry.reject(new Error(`Cast receiver rejected command (${reason}).`));
        } else {
          entry.resolve(json);
        }
      }
    }
  }

  private buildFrame(
    sourceId: string,
    destinationId: string,
    namespace: string,
    payload: Record<string, unknown>
  ): Buffer {
    const body = encodeCastMessage({
      protocolVersion: 0,
      sourceId,
      destinationId,
      namespace,
      payloadType: 0,
      payloadUtf8: JSON.stringify(payload),
    });
    const header = Buffer.allocUnsafe(4);
    header.writeUInt32BE(body.length, 0);
    return Buffer.concat([header, body]);
  }

  sendJson(
    sourceId: string,
    destinationId: string,
    namespace: string,
    payload: Record<string, unknown>
  ): void {
    if (this.closed || this.socket.destroyed) return;
    const frame = this.buildFrame(sourceId, destinationId, namespace, payload);
    try {
      this.socket.write(frame);
    } catch {
      // ignore write error on closing socket
    }
  }

  sendJsonFlushed(
    sourceId: string,
    destinationId: string,
    namespace: string,
    payload: Record<string, unknown>
  ): Promise<void> {
    if (this.closed || this.socket.destroyed) {
      return Promise.reject(new Error('Cast connection is closed.'));
    }
    const frame = this.buildFrame(sourceId, destinationId, namespace, payload);
    return new Promise((resolve, reject) => {
      try {
        this.socket.write(frame, (err) => {
          if (err) reject(err);
          else resolve();
        });
      } catch (err) {
        reject(err instanceof Error ? err : new Error('Failed to write Cast frame.'));
      }
    });
  }

  private requestReceiver(
    payload: Record<string, unknown>,
    timeoutMs = 7000
  ): Promise<Record<string, unknown>> {
    const requestId = this.nextRequestId++;
    return new Promise((resolve, reject) => {
      if (this.closed) {
        reject(new Error('Cast connection is closed.'));
        return;
      }
      const timer = setTimeout(() => {
        this.pending.delete(requestId);
        reject(new Error('Cast receiver did not respond in time.'));
      }, timeoutMs);
      this.pending.set(requestId, { resolve, reject, timer });
      this.sendJson('sender-0', 'receiver-0', NS_RECEIVER, { ...payload, requestId });
    });
  }

  async getStatus(timeoutMs = 5000): Promise<CastReceiverStatusPayload> {
    const res = await this.requestReceiver({ type: 'GET_STATUS' }, timeoutMs);
    return (res.status as CastReceiverStatusPayload) || {};
  }

  async stopSession(sessionId: string, timeoutMs = 5000): Promise<void> {
    await this.requestReceiver({ type: 'STOP', sessionId }, timeoutMs);
  }

  async launchDashCast(timeoutMs = 8000): Promise<CastApplicationSession> {
    const res = await this.requestReceiver(
      { type: 'LAUNCH', appId: DASHCAST_APP_ID },
      timeoutMs
    );
    const status = (res.status as CastReceiverStatusPayload) || {};
    const apps = Array.isArray(status.applications) ? status.applications : [];
    const session = apps.find((a) => a.appId === DASHCAST_APP_ID);
    if (!session || !session.transportId) {
      throw new Error('DashCast launched without an active transport session.');
    }
    return session;
  }

  async sendDashCastUrl(transportId: string, url: string): Promise<void> {
    const senderId = `client-folio-${Math.floor(Math.random() * 1_000_000)}`;
    await this.sendJsonFlushed(senderId, transportId, NS_CONNECTION, { type: 'CONNECT' });
    await this.sendJsonFlushed(senderId, transportId, NS_DASHCAST, {
      url,
      force: true,
      reload: false,
      reload_time: 0,
    });
  }

  close(): void {
    if (this.closed) return;
    try {
      if (!this.socket.destroyed && this.socket.writable) {
        const closeFrame = this.buildFrame('sender-0', 'receiver-0', NS_CONNECTION, {
          type: 'CLOSE',
        });
        this.socket.write(closeFrame);
      }
    } catch {
      // ignore close frame error
    }
    this.closed = true;
    this.failAllPending(new Error('Cast connection closed.'));
    try {
      this.socket.end();
      this.socket.destroy();
    } catch {
      // ignore
    }
  }
}
