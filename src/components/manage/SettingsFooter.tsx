import React, { useEffect, useState } from 'react';
import { ExternalLink, X } from 'lucide-react';

type AttributionTab = 'credits' | 'images';

interface CreditEntry {
  name: string;
  role: string;
  license: string;
  url: string;
}

interface CreditGroup {
  heading: string;
  items: CreditEntry[];
}

interface SampleImageCredit {
  title: string;
  collection: string;
  orientation: string;
  photographer: string;
  profileUrl: string;
}

const GITHUB_REPO_URL = 'https://github.com/ZePWN/Folio';
const GPLV3_LICENSE_URL = 'https://www.gnu.org/licenses/gpl-3.0.en.html';
const ANOKA_URL = 'https://anoka.no';
const UNSPLASH_URL = 'https://unsplash.com/';
const UNSPLASH_LICENSE_URL = 'https://unsplash.com/license';

const CREDIT_GROUPS: CreditGroup[] = [
  {
    heading: 'Frontend & Typography',
    items: [
      {
        name: 'React & React DOM',
        role: 'Declarative user interface library powering the mosaic canvas and management console',
        license: 'MIT',
        url: 'https://react.dev/',
      },
      {
        name: 'Vite',
        role: 'Fast frontend dev server and production bundler',
        license: 'MIT',
        url: 'https://vite.dev/',
      },
      {
        name: 'Tailwind CSS',
        role: 'Utility-first styling engine for the darkroom interface',
        license: 'MIT',
        url: 'https://tailwindcss.com/',
      },
      {
        name: 'Lucide',
        role: 'Crisp open-source iconography across HUD controls and settings',
        license: 'ISC',
        url: 'https://lucide.dev/',
      },
      {
        name: 'TypeScript',
        role: 'Static typing across client, server, and shared models',
        license: 'Apache-2.0',
        url: 'https://www.typescriptlang.org/',
      },
      {
        name: 'Google Fonts (Cormorant Garamond, Outfit, DM Sans, JetBrains Mono)',
        role: 'Editorial serif, geometric display, UI sans, and tabular monospace typefaces',
        license: 'OFL-1.1',
        url: 'https://fonts.google.com/',
      },
    ],
  },
  {
    heading: 'Backend & Media Processing',
    items: [
      {
        name: 'Express',
        role: 'Lightweight HTTP server, API routes, and Server-Sent Events live sync',
        license: 'MIT',
        url: 'https://expressjs.com/',
      },
      {
        name: 'FFmpeg & ffprobe',
        role: 'Server-side video probing, automatic 30-second trimming, faststart packaging, and poster extraction',
        license: 'LGPL / GPL',
        url: 'https://ffmpeg.org/',
      },
      {
        name: 'Multer',
        role: 'Multipart disk-staged upload handling for photos, videos, and ZIP archives',
        license: 'MIT',
        url: 'https://github.com/expressjs/multer',
      },
      {
        name: 'adm-zip',
        role: 'Pure-JavaScript ZIP archive extraction for multi-architecture compatibility',
        license: 'MIT',
        url: 'https://github.com/cthackers/adm-zip',
      },
      {
        name: 'exifr',
        role: 'Fast EXIF camera, lens, and exposure metadata extraction',
        license: 'MIT',
        url: 'https://github.com/MikeKovarik/exifr',
      },
      {
        name: 'image-size',
        role: 'Zero-native-dependency image dimension parsing for aspect-ratio matching',
        license: 'MIT',
        url: 'https://github.com/image-size/image-size',
      },
      {
        name: 'dotenv & esbuild',
        role: 'Environment loading and lightweight production server bundling',
        license: 'BSD-2-Clause / MIT',
        url: 'https://esbuild.github.io/',
      },
    ],
  },
  {
    heading: 'Open Data & Integrations',
    items: [
      {
        name: 'Open-Meteo',
        role: 'Free, open-source weather forecast and city geocoding API',
        license: 'CC-BY-4.0',
        url: 'https://open-meteo.com/',
      },
      {
        name: 'Google Identity Services & Drive API',
        role: 'Optional client-side read-only Google Drive media import',
        license: 'Google APIs Terms',
        url: 'https://developers.google.com/drive',
      },
    ],
  },
];

const SAMPLE_IMAGE_CREDITS: SampleImageCredit[] = [
  {
    title: 'Concrete Steps in Late Sun',
    collection: 'Architectural Minimalism',
    orientation: 'Wide 16:10',
    photographer: 'Declan Sun',
    profileUrl: 'https://unsplash.com/@declansun',
  },
  {
    title: 'Basalt Sea Cliffs in Fog',
    collection: 'Quiet Horizons',
    orientation: 'Landscape 3:2',
    photographer: 'Adam Jang',
    profileUrl: 'https://unsplash.com/@adamjang',
  },
  {
    title: 'Stoneware & Linen Study',
    collection: 'Material Studies',
    orientation: 'Portrait 2:3',
    photographer: 'Priscilla Du Preez',
    profileUrl: 'https://unsplash.com/@priscilladupreez',
  },
  {
    title: 'Monochrome Oculus',
    collection: 'Architectural Minimalism · Material Studies',
    orientation: 'Landscape 3:2',
    photographer: 'Eric Xie',
    profileUrl: 'https://unsplash.com/@keyitiaosuqin',
  },
  {
    title: 'Cypress Ridge in Mist',
    collection: 'Quiet Horizons',
    orientation: 'Portrait 3:4',
    photographer: 'nella n.',
    profileUrl: 'https://unsplash.com/@nlln8',
  },
  {
    title: 'Ochre Dunes, Low Light',
    collection: 'Quiet Horizons',
    orientation: 'Landscape 3:2',
    photographer: 'Wolfgang Hasselmann',
    profileUrl: 'https://unsplash.com/@wolfgang_hasselmann',
  },
];

const MODAL_TABS: Array<{ id: AttributionTab; label: string }> = [
  { id: 'credits', label: 'Open Source Credits' },
  { id: 'images', label: 'Image Credits' },
];

export const SettingsFooter: React.FC = () => {
  const [activeTab, setActiveTab] = useState<AttributionTab | null>(null);

  // Capture Escape so closing the modal does not dismiss the Management Console
  useEffect(() => {
    if (!activeTab) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        setActiveTab(null);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [activeTab]);

  return (
    <>
      <footer className="mt-16 pt-7 border-t border-[#202024] flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-[#8e8e96]">
        <p className="text-[#a1a1aa] leading-relaxed">
          <span className="text-[#f4f4f5] font-medium">Folio</span>
          <span className="mx-1.5 text-[#52525b]" aria-hidden="true">
            ·
          </span>
          <a
            href={ANOKA_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-[#e5a93b] transition-colors"
          >
            By Anoka
          </a>
          <span className="mx-1.5 text-[#52525b]" aria-hidden="true">
            ·
          </span>
          <span>From Bergen ❤️</span>
          <span className="mx-1.5 text-[#52525b]" aria-hidden="true">
            ·
          </span>
          <span>Provided free and open</span>
        </p>

        <nav
          aria-label="License and credits"
          className="flex flex-wrap items-center gap-y-2 gap-x-2 text-xs"
        >
          <a
            href={GPLV3_LICENSE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="font-[var(--font-mono)] text-[11px] text-[#a1a1aa] hover:text-[#e5a93b] transition-colors whitespace-nowrap"
          >
            GPLv3
          </a>

          <span className="text-[#3f3f46]" aria-hidden="true">
            ·
          </span>

          <a
            href={GITHUB_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[#a1a1aa] hover:text-[#e5a93b] transition-colors whitespace-nowrap"
          >
            <span>GitHub</span>
            <ExternalLink className="w-3 h-3 opacity-70" />
          </a>

          <span className="text-[#3f3f46]" aria-hidden="true">
            ·
          </span>

          <button
            type="button"
            onClick={() => setActiveTab('credits')}
            className="text-[#a1a1aa] hover:text-[#f4f4f5] transition-colors whitespace-nowrap cursor-pointer"
          >
            Open Source Credits
          </button>

          <span className="text-[#3f3f46]" aria-hidden="true">
            ·
          </span>

          <button
            type="button"
            onClick={() => setActiveTab('images')}
            className="text-[#a1a1aa] hover:text-[#f4f4f5] transition-colors whitespace-nowrap cursor-pointer"
          >
            Image Credits
          </button>
        </nav>
      </footer>

      {activeTab && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setActiveTab(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Folio credits"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl max-h-[85vh] rounded-xl bg-[#141416] border border-[#262629] shadow-2xl flex flex-col overflow-hidden"
          >
            {/* Modal Header */}
            <div className="px-6 pt-5 pb-0 border-b border-[#222226] shrink-0">
              <div className="flex items-start justify-between gap-4 pb-4">
                <div>
                  <h3 className="font-[var(--font-display)] text-lg font-medium text-[#f4f4f5]">
                    Credits &amp; Attributions
                  </h3>
                  <p className="text-xs text-[#8e8e96] mt-0.5">
                    Folio ·{' '}
                    <a
                      href={ANOKA_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hover:text-[#e5a93b] transition-colors"
                    >
                      By Anoka
                    </a>{' '}
                    · From Bergen ❤️ · Licensed under{' '}
                    <a
                      href={GPLV3_LICENSE_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hover:text-[#e5a93b] transition-colors"
                    >
                      GPLv3
                    </a>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab(null)}
                  aria-label="Close credits dialog"
                  className="p-2 rounded-lg text-[#a1a1aa] hover:text-[#f4f4f5] hover:bg-white/5 transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center gap-6 overflow-x-auto text-sm">
                {MODAL_TABS.map((tab) => {
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`pb-3 whitespace-nowrap shrink-0 border-b transition-colors cursor-pointer ${
                        active
                          ? 'text-[#f4f4f5] border-[#e5a93b]'
                          : 'text-[#8e8e96] border-transparent hover:text-[#f4f4f5]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto folio-scroll p-6 space-y-6">
              {activeTab === 'credits' && (
                <div className="space-y-7">
                  <p className="text-xs text-[#a1a1aa] leading-relaxed">
                    Folio stands on the shoulders of the open-source community. Thank you to the maintainers and contributors of every library, tool, font, and open dataset used to build this gallery.
                  </p>

                  {CREDIT_GROUPS.map((group) => (
                    <div key={group.heading} className="space-y-2.5">
                      <h4 className="text-xs uppercase tracking-[0.12em] text-[#8e8e96] font-medium">
                        {group.heading}
                      </h4>
                      <div className="divide-y divide-[#202024] border-t border-b border-[#202024]">
                        {group.items.map((item) => (
                          <div
                            key={item.name}
                            className="py-3 flex flex-col sm:flex-row sm:items-baseline justify-between gap-1.5"
                          >
                            <div className="min-w-0">
                              <a
                                href={item.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 text-sm font-medium text-[#f4f4f5] hover:text-[#e5a93b] transition-colors"
                              >
                                <span>{item.name}</span>
                                <ExternalLink className="w-3 h-3 opacity-60 shrink-0" />
                              </a>
                              <p className="text-xs text-[#8e8e96] mt-0.5 leading-relaxed">
                                {item.role}
                              </p>
                            </div>
                            <span className="font-[var(--font-mono)] text-[11px] text-[#a1a1aa] shrink-0">
                              {item.license}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {activeTab === 'images' && (
                <div className="space-y-6">
                  <div className="space-y-1.5">
                    <h4 className="text-sm font-medium text-[#f4f4f5]">
                      Bundled Sample Photography
                    </h4>
                    <p className="text-xs text-[#a1a1aa] leading-relaxed">
                      Folio ships with six curated photographs sourced from{' '}
                      <a
                        href={UNSPLASH_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#f4f4f5] hover:text-[#e5a93b] transition-colors"
                      >
                        Unsplash
                      </a>{' '}
                      under the{' '}
                      <a
                        href={UNSPLASH_LICENSE_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#f4f4f5] hover:text-[#e5a93b] transition-colors"
                      >
                        Unsplash License
                      </a>{' '}
                      for offline preview across portrait and landscape mosaic frames. They may be deleted or restored anytime from the Galleries tab.
                    </p>
                  </div>

                  <div className="divide-y divide-[#202024] border-t border-b border-[#202024]">
                    {SAMPLE_IMAGE_CREDITS.map((img) => (
                      <div
                        key={img.title}
                        className="py-3 flex flex-col sm:flex-row sm:items-baseline justify-between gap-1.5"
                      >
                        <div>
                          <span className="font-[var(--font-serif)] text-base text-[#f4f4f5]">
                            {img.title}
                          </span>
                          <span className="ml-2 text-xs text-[#8e8e96]">{img.collection}</span>
                          <div className="text-xs text-[#8e8e96] mt-0.5">
                            Photo by{' '}
                            <a
                              href={img.profileUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[#d4d4d8] hover:text-[#e5a93b] transition-colors"
                            >
                              <span>{img.photographer}</span>
                              <ExternalLink className="w-2.5 h-2.5 opacity-60 shrink-0" />
                            </a>{' '}
                            on{' '}
                            <a
                              href={UNSPLASH_URL}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[#a1a1aa] hover:text-[#e5a93b] transition-colors"
                            >
                              Unsplash
                            </a>
                          </div>
                        </div>
                        <span className="font-[var(--font-mono)] text-[11px] text-[#71717a] shrink-0">
                          {img.orientation} · Unsplash License
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="rounded-lg bg-[#0b0b0c] border border-[#222226] p-4 space-y-1.5">
                    <h4 className="text-xs font-medium text-[#f4f4f5]">
                      User Photographs &amp; Videos
                    </h4>
                    <p className="text-xs text-[#8e8e96] leading-relaxed">
                      All photos and videos you upload locally, extract from ZIP archives, or import from Google Drive remain stored privately on your own host and belong exclusively to their respective photographers and creators. Embedded EXIF camera, lens, and date metadata is preserved for optional display overlays.
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-3.5 border-t border-[#222226] bg-[#111113] flex items-center justify-between gap-4 shrink-0">
              <span className="text-xs text-[#71717a]">
                Folio ·{' '}
                <a
                  href={ANOKA_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-[#e5a93b] transition-colors"
                >
                  By Anoka
                </a>{' '}
                · From Bergen ❤️
              </span>
              <button
                type="button"
                onClick={() => setActiveTab(null)}
                className="h-8 px-3.5 rounded-lg bg-[#222226] hover:bg-[#2c2c32] text-xs text-[#f4f4f5] transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
