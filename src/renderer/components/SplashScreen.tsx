import { Anchor } from 'lucide-react'

export function SplashScreen({ fading }: { fading: boolean }): JSX.Element {
  return (
    <>
      <style>{`
        @keyframes splash-logo {
          0% { opacity: 0; transform: scale(0.5) translateY(20px); }
          100% { opacity: 1; transform: scale(1) translateY(0); }
        }
        @keyframes splash-text {
          0% { opacity: 0; transform: translateY(12px); }
          100% { opacity: 1; transform: translateY(0); }
        }
        @keyframes splash-fade-out {
          0% { opacity: 1; }
          100% { opacity: 0; }
        }
        @keyframes morph-1 {
          0%   { d: path('M 220 100 C 280 40, 360 80, 340 160 C 320 240, 260 300, 200 280 C 140 260, 60 240, 80 160 C 100 80, 160 160, 220 100 Z'); }
          25%  { d: path('M 240 80 C 310 60, 380 120, 350 180 C 320 240, 240 310, 180 270 C 120 230, 40 200, 70 140 C 100 80, 170 100, 240 80 Z'); }
          50%  { d: path('M 200 110 C 270 50, 350 100, 330 170 C 310 240, 270 290, 190 290 C 110 290, 50 220, 90 150 C 130 80, 130 170, 200 110 Z'); }
          75%  { d: path('M 230 90 C 300 50, 370 110, 340 190 C 310 270, 250 300, 190 260 C 130 220, 60 210, 80 140 C 100 70, 160 130, 230 90 Z'); }
          100% { d: path('M 220 100 C 280 40, 360 80, 340 160 C 320 240, 260 300, 200 280 C 140 260, 60 240, 80 160 C 100 80, 160 160, 220 100 Z'); }
        }
        @keyframes morph-2 {
          0%   { d: path('M 200 120 C 260 60, 340 90, 320 170 C 300 250, 250 290, 180 270 C 110 250, 60 220, 80 150 C 100 80, 140 180, 200 120 Z'); }
          33%  { d: path('M 230 100 C 300 40, 360 110, 340 180 C 320 250, 260 310, 190 280 C 120 250, 50 200, 70 130 C 90 60, 160 160, 230 100 Z'); }
          66%  { d: path('M 210 130 C 280 70, 350 100, 330 180 C 310 260, 240 300, 170 280 C 100 260, 50 230, 90 150 C 130 70, 140 190, 210 130 Z'); }
          100% { d: path('M 200 120 C 260 60, 340 90, 320 170 C 300 250, 250 290, 180 270 C 110 250, 60 220, 80 150 C 100 80, 140 180, 200 120 Z'); }
        }
        @keyframes morph-3 {
          0%   { d: path('M 210 110 C 270 50, 350 100, 330 170 C 310 240, 260 300, 190 280 C 120 260, 50 230, 80 150 C 110 70, 150 170, 210 110 Z'); }
          50%  { d: path('M 230 90 C 290 40, 360 90, 340 170 C 320 250, 240 310, 180 270 C 120 230, 60 210, 90 140 C 120 70, 170 140, 230 90 Z'); }
          100% { d: path('M 210 110 C 270 50, 350 100, 330 170 C 310 240, 260 300, 190 280 C 120 260, 50 230, 80 150 C 110 70, 150 170, 210 110 Z'); }
        }
        @keyframes drift-1 {
          0%   { transform: translate(-50%, -50%) rotate(0deg); }
          50%  { transform: translate(-45%, -55%) rotate(15deg); }
          100% { transform: translate(-50%, -50%) rotate(0deg); }
        }
        @keyframes drift-2 {
          0%   { transform: translate(-50%, -50%) rotate(0deg); }
          50%  { transform: translate(-55%, -45%) rotate(-20deg); }
          100% { transform: translate(-50%, -50%) rotate(0deg); }
        }
        @keyframes drift-3 {
          0%   { transform: translate(-50%, -50%) rotate(0deg); }
          50%  { transform: translate(-48%, -52%) rotate(10deg); }
          100% { transform: translate(-50%, -50%) rotate(0deg); }
        }
        .splash-logo {
          animation: splash-logo 0.5s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
        .splash-name {
          opacity: 0;
          animation: splash-text 0.45s cubic-bezier(0.16, 1, 0.3, 1) 0.3s forwards;
        }
        .splash-tagline {
          opacity: 0;
          animation: splash-text 0.45s cubic-bezier(0.16, 1, 0.3, 1) 0.55s forwards;
        }
        .splash-exit {
          animation: splash-fade-out 0.3s ease-out forwards;
        }
        .amoeba-wrap {
          position: absolute;
          top: 50%;
          left: 50%;
        }
        .amoeba-wrap-1 {
          width: 650px;
          height: 650px;
          animation: drift-1 5s ease-in-out infinite;
        }
        .amoeba-wrap-2 {
          width: 550px;
          height: 550px;
          animation: drift-2 6s ease-in-out infinite;
        }
        .amoeba-wrap-3 {
          width: 480px;
          height: 480px;
          animation: drift-3 7s ease-in-out infinite;
        }
        .amoeba-path-1 {
          animation: morph-1 4s ease-in-out infinite;
        }
        .amoeba-path-2 {
          animation: morph-2 5s ease-in-out infinite;
        }
        .amoeba-path-3 {
          animation: morph-3 6s ease-in-out infinite;
        }
      `}</style>
      <div
        className={`fixed inset-0 z-[9999] flex flex-col items-center justify-center overflow-hidden bg-background ${fading ? 'splash-exit' : ''}`}
      >
        {/* Amoeba blob 1 - largest, lightest */}
        <div className="amoeba-wrap amoeba-wrap-1">
          <svg viewBox="0 0 400 400" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">
            <path
              className="amoeba-path-1"
              d="M 220 100 C 280 40, 360 80, 340 160 C 320 240, 260 300, 200 280 C 140 260, 60 240, 80 160 C 100 80, 160 160, 220 100 Z"
              fill="hsl(var(--primary) / 0.12)"
            />
          </svg>
        </div>

        {/* Amoeba blob 2 - medium */}
        <div className="amoeba-wrap amoeba-wrap-2">
          <svg viewBox="0 0 400 400" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">
            <path
              className="amoeba-path-2"
              d="M 200 120 C 260 60, 340 90, 320 170 C 300 250, 250 290, 180 270 C 110 250, 60 220, 80 150 C 100 80, 140 180, 200 120 Z"
              fill="hsl(var(--primary) / 0.08)"
            />
          </svg>
        </div>

        {/* Amoeba blob 3 - smallest, most opaque */}
        <div className="amoeba-wrap amoeba-wrap-3">
          <svg viewBox="0 0 400 400" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">
            <path
              className="amoeba-path-3"
              d="M 210 110 C 270 50, 350 100, 330 170 C 310 240, 260 300, 190 280 C 120 260, 50 230, 80 150 C 110 70, 150 170, 210 110 Z"
              fill="hsl(var(--primary) / 0.18)"
            />
          </svg>
        </div>

        {/* Content on top */}
        <div className="relative z-10 flex flex-col items-center">
          <div className="splash-logo mb-5">
            <Anchor className="h-20 w-20 text-primary" strokeWidth={1.5} />
          </div>
          <h1 className="splash-name text-4xl font-bold tracking-tight">Helmer</h1>
          <p className="splash-tagline mt-2 text-lg text-muted-foreground">
            Manage Helm Like a Pro
          </p>
        </div>
      </div>
    </>
  )
}
