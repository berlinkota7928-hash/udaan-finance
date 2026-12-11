import React from "react";

type WelcomeScreenProps = {
  onGetStarted?: () => void;
};

export default function WelcomeScreen({
  onGetStarted = () => {
    // Replace this with your navigation to the login/signup screen.
  },
}: WelcomeScreenProps) {
  return (
    <main className="relative flex min-h-[100svh] w-full items-center justify-center overflow-hidden bg-gradient-to-br from-white via-[#eef6ff] to-[#c9e4ff] px-5 py-10 text-[#082958]">
      {/* Top navy-and-gold corner sweep */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-0 top-0 h-44 w-full overflow-hidden"
      >
        <div className="absolute -left-[12%] -top-28 h-52 w-[125%] -rotate-[13deg] rounded-[50%] bg-[#082958]" />
        <div className="absolute -left-[12%] -top-[106px] h-52 w-[125%] -rotate-[13deg] rounded-[50%] border-b-[5px] border-[#eab52d]" />
      </div>

      {/* Soft blue lower waves */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 left-0 h-[38%] w-full overflow-hidden"
      >
        <div className="absolute -bottom-36 -left-[18%] h-64 w-[140%] rotate-[-9deg] rounded-[50%] bg-[#d9edff]/80" />
        <div className="absolute -bottom-44 -left-[18%] h-64 w-[140%] rotate-[-9deg] rounded-[50%] border-t-[4px] border-[#eab52d]" />
      </div>

      <section className="relative z-10 mx-auto flex w-full max-w-[480px] flex-col items-center text-center">
        {/* Logo lockup: replace the SVG with your official logo asset for an exact brand match. */}
        <div className="flex w-full items-center justify-center gap-2">
          <svg
            viewBox="0 0 150 150"
            role="img"
            aria-label="Udaan Finance bird U logo"
            className="h-[104px] w-[104px] shrink-0 sm:h-[120px] sm:w-[120px]"
          >
            <path
              d="M28 24 L28 91 C28 119 44 132 70 132 C98 132 113 116 113 88 L113 47"
              fill="none"
              stroke="#082958"
              strokeWidth="24"
              strokeLinecap="square"
            />
            <path
              d="M15 91 C27 132 66 143 94 111 C110 94 119 67 132 37"
              fill="none"
              stroke="#edae13"
              strokeWidth="11"
              strokeLinecap="round"
            />
            <path
              d="M79 25 C91 8 112 11 129 22 C119 23 114 31 111 39 C101 31 92 35 85 43 C88 34 84 29 79 25Z"
              fill="#edae13"
            />
            <path
              d="M91 39 C79 51 69 62 58 75"
              fill="none"
              stroke="#edae13"
              strokeWidth="5"
              strokeLinecap="round"
            />
          </svg>

          <div className="min-w-0 text-left">
            <div className="whitespace-nowrap text-[clamp(1.75rem,7vw,2.65rem)] font-extrabold leading-none tracking-[-0.06em]">
              <span className="text-[#082958]">Udaan</span>
              <span className="text-[#e8a900]">Finance</span>
              <sup className="ml-1 align-top text-[0.28em] font-bold tracking-normal text-[#082958]">
                ®
              </sup>
            </div>
            <p className="mt-2 whitespace-nowrap text-[clamp(0.68rem,2.7vw,0.95rem)] font-semibold italic text-[#082958]">
              Loans for a Better Tomorrow
            </p>
            <div className="mt-2 h-[2px] w-full bg-[#e8ad17]" />
          </div>
        </div>

        {/* Services */}
        <p className="mt-16 flex w-full items-center justify-center gap-2 whitespace-nowrap text-[clamp(0.86rem,3.5vw,1.2rem)] font-semibold sm:gap-4">
          <span>Loan</span>
          <span className="text-[#e8ad17]">•</span>
          <span>Credit Card</span>
          <span className="text-[#e8ad17]">•</span>
          <span>Pay Later</span>
        </p>

        {/* Primary action */}
        <button
          type="button"
          onClick={onGetStarted}
          className="mt-28 flex min-h-[68px] w-full items-center justify-center gap-5 rounded-full border-[2px] border-[#e8ad17] bg-[#082958] px-7 py-4 text-xl font-bold text-white shadow-[0_8px_18px_rgba(8,41,88,0.22)] transition hover:bg-[#103b73] active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-300 sm:text-2xl"
        >
          <span>Get Started</span>
          <span aria-hidden="true" className="text-3xl leading-none">
            →
          </span>
        </button>
      </section>
    </main>
  );
}
