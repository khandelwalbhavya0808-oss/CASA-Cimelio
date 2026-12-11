import React from 'react';

export function CasaCimelioCrest({ className = 'w-12 h-12 text-primary' }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <circle cx="24" cy="24" r="21" stroke="currentColor" strokeWidth="1.25" />
      <path
        d="M29.5 17.5C27.8 15.8 25.5 15 23 15C17.8 15 14 19 14 24C14 29 17.8 33 23 33C25.5 33 27.8 32.2 29.5 30.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path
        d="M33.5 19.5C32.2 18.2 30.5 17.5 28.5 17.5C24.8 17.5 22 20.4 22 24C22 27.6 24.8 30.5 28.5 30.5C30.5 30.5 32.2 29.8 33.5 28.5"
        stroke="#B89352"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function GarmentArtwork({
  variant,
  title,
}: {
  variant: 'monogram-tee' | 'terrace-pant' | 'meridian-trouser';
  title: string;
}) {
  if (variant === 'monogram-tee') {
    return (
      <div
        className="w-full h-full flex flex-col items-center justify-center p-6 relative overflow-hidden"
        style={{
          background:
            'radial-gradient(circle at 30% 25%, #FEFCFA 0%, #F4F0EB 62%, #EAE3D9 100%)',
        }}
        role="img"
        aria-label={title}
      >
        <div
          className="absolute inset-0 opacity-25 pointer-events-none"
          style={{
            backgroundImage:
              'repeating-linear-gradient(0deg, rgba(49,17,20,0.06) 0px, rgba(49,17,20,0.06) 1px, transparent 1px, transparent 4px)',
          }}
        />
        <svg className="w-4/5 max-w-[210px] h-auto drop-shadow-sm" viewBox="0 0 220 260" fill="none">
          <path
            d="M44 48 L78 32 Q110 46 142 32 L176 48 L206 96 L176 114 L162 88 L162 226 L58 226 L58 88 L44 114 L14 96 Z"
            fill="#FBF7F2"
            stroke="#311114"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path
            d="M78 32 Q110 54 142 32"
            stroke="#B89352"
            strokeWidth="1.4"
            fill="none"
          />
          <path
            d="M76 37 Q110 58 144 37"
            stroke="#311114"
            strokeWidth="1"
            strokeDasharray="2 3"
            fill="none"
          />
          <circle cx="136" cy="96" r="13" stroke="#B89352" strokeWidth="1" />
          <path
            d="M139 91.5C137.8 90.3 136.2 89.8 134.5 89.8C131 89.8 128.5 92.5 128.5 96C128.5 99.5 131 102.2 134.5 102.2C136.2 102.2 137.8 101.7 139 100.5"
            stroke="#311114"
            strokeWidth="1.15"
            strokeLinecap="round"
          />
          <line x1="58" y1="214" x2="162" y2="214" stroke="#D5C2C2" strokeWidth="1" strokeDasharray="3 3" />
        </svg>
        <span className="mt-3 font-label text-[10px] uppercase tracking-[0.2em] text-on-surface-variant">
          280 GSM · Warm Ivory
        </span>
      </div>
    );
  }

  if (variant === 'terrace-pant') {
    return (
      <div
        className="w-full h-full flex flex-col items-center justify-center p-6 relative overflow-hidden"
        style={{
          background:
            'radial-gradient(circle at 50% 20%, #7C4B2C 0%, #673A1E 55%, #4A2814 100%)',
        }}
        role="img"
        aria-label={title}
      >
        <div
          className="absolute inset-0 opacity-20 pointer-events-none"
          style={{
            backgroundImage:
              'repeating-linear-gradient(90deg, rgba(251,247,242,0.12) 0px, rgba(251,247,242,0.12) 1px, transparent 1px, transparent 6px), repeating-linear-gradient(0deg, rgba(251,247,242,0.1) 0px, rgba(251,247,242,0.1) 1px, transparent 1px, transparent 6px)',
          }}
        />
        <svg className="w-3/4 max-w-[190px] h-auto" viewBox="0 0 200 260" fill="none">
          <path
            d="M52 24 L148 24 L162 238 L116 238 L100 112 L84 238 L38 238 Z"
            fill="#563018"
            stroke="#FBF7F2"
            strokeOpacity="0.7"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <line x1="52" y1="40" x2="148" y2="40" stroke="#B89352" strokeWidth="1.3" />
          <path d="M96 40 Q88 64 82 76 M104 40 Q112 64 118 76" stroke="#FBF7F2" strokeWidth="1.3" strokeLinecap="round" />
          <line x1="74" y1="40" x2="62" y2="230" stroke="#FBF7F2" strokeOpacity="0.28" strokeWidth="1" strokeDasharray="3 4" />
          <line x1="126" y1="40" x2="138" y2="230" stroke="#FBF7F2" strokeOpacity="0.28" strokeWidth="1" strokeDasharray="3 4" />
        </svg>
        <span className="mt-3 font-label text-[10px] uppercase tracking-[0.2em] text-on-primary/80">
          Umber Brown · Flax Linen
        </span>
      </div>
    );
  }

  return (
    <div
      className="w-full h-full flex flex-col items-center justify-center p-6 relative overflow-hidden"
      style={{
        background:
          'radial-gradient(circle at 40% 20%, #EFE8DF 0%, #DFD4C6 58%, #CFC0AE 100%)',
      }}
      role="img"
      aria-label={title}
    >
      <div
        className="absolute inset-0 opacity-20 pointer-events-none"
        style={{
          backgroundImage:
            'repeating-linear-gradient(135deg, rgba(49,17,20,0.08) 0px, rgba(49,17,20,0.08) 1px, transparent 1px, transparent 5px)',
        }}
      />
      <svg className="w-3/4 max-w-[190px] h-auto" viewBox="0 0 200 260" fill="none">
        <path
          d="M54 24 L146 24 L154 238 L116 238 L100 108 L84 238 L46 238 Z"
          fill="#856A54"
          stroke="#311114"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        <rect x="54" y="24" width="92" height="16" fill="#735A45" stroke="#311114" strokeWidth="1.2" />
        <circle cx="106" cy="32" r="2.2" fill="#B89352" />
        <line x1="74" y1="40" x2="66" y2="232" stroke="#FBF7F2" strokeOpacity="0.45" strokeWidth="1.1" />
        <line x1="126" y1="40" x2="134" y2="232" stroke="#FBF7F2" strokeOpacity="0.45" strokeWidth="1.1" />
        <line x1="46" y1="226" x2="84" y2="226" stroke="#311114" strokeWidth="1" strokeDasharray="2 3" />
        <line x1="116" y1="226" x2="154" y2="226" stroke="#311114" strokeWidth="1" strokeDasharray="2 3" />
      </svg>
      <span className="mt-3 font-label text-[10px] uppercase tracking-[0.2em] text-primary">
        Walnut Taupe · 2/2 Twill
      </span>
    </div>
  );
}

export function FabricTextureCanvas({ pattern }: { pattern: 'poplin' | 'wool-silk' | 'interlock' }) {
  if (pattern === 'poplin') {
    return (
      <div
        className="w-full h-full relative"
        style={{
          background: 'linear-gradient(125deg, #270C0E 0%, #311114 45%, #462023 100%)',
        }}
      >
        <div
          className="absolute inset-0 opacity-35"
          style={{
            backgroundImage:
              'repeating-linear-gradient(0deg, rgba(251,247,242,0.12) 0px, rgba(251,247,242,0.12) 1px, transparent 1px, transparent 4px), repeating-linear-gradient(90deg, rgba(184,147,82,0.12) 0px, rgba(184,147,82,0.12) 1px, transparent 1px, transparent 4px)',
          }}
        />
        <div className="absolute top-10 right-12 hidden lg:flex flex-col items-end gap-1 text-on-primary/65 font-label text-[11px] uppercase tracking-widest">
          <span>Selvedge · 130 GSM</span>
          <span>Extra-Long-Staple Poplin</span>
        </div>
      </div>
    );
  }

  if (pattern === 'wool-silk') {
    return (
      <div
        className="w-full h-full relative"
        style={{
          background: 'linear-gradient(135deg, #4B2914 0%, #673A1E 50%, #7F4E2D 100%)',
        }}
      >
        <div
          className="absolute inset-0 opacity-35"
          style={{
            backgroundImage:
              'repeating-linear-gradient(135deg, rgba(251,247,242,0.16) 0px, rgba(251,247,242,0.16) 2px, transparent 2px, transparent 7px)',
          }}
        />
        <div className="absolute top-10 right-12 hidden lg:flex flex-col items-end gap-1 text-on-primary/70 font-label text-[11px] uppercase tracking-widest">
          <span>2/2 Diagonal Twill · 240 GSM</span>
          <span>85% Wool · 15% Mulberry Silk</span>
        </div>
      </div>
    );
  }

  return (
    <div
      className="w-full h-full relative"
      style={{
        background: 'linear-gradient(135deg, #DDD5CB 0%, #E6E2DD 52%, #F1ECE6 100%)',
      }}
    >
      <div
        className="absolute inset-0 opacity-45"
        style={{
          backgroundImage:
            'radial-gradient(circle at 2px 2px, rgba(49,17,20,0.14) 1px, transparent 0)',
          backgroundSize: '6px 6px',
        }}
      />
      <div className="absolute top-10 right-12 hidden lg:flex flex-col items-end gap-1 text-on-surface/60 font-label text-[11px] uppercase tracking-widest">
        <span>Double-Knit Interlock · 280 GSM</span>
        <span>100% Combed Organic Cotton</span>
      </div>
    </div>
  );
}
