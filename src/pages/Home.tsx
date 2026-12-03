import BoomerangVideoBg from '../components/BoomerangVideoBg';
import Location from '../components/Location';
import Projects from '../components/Projects';
import { ui } from '../copy';
import { Link } from '../router';

export default function Home() {
  const h = ui.home;
  return (
    <>
      <section className="relative flex flex-col items-center overflow-hidden min-h-svh">
        <BoomerangVideoBg />

        <div className="relative z-10 flex flex-col items-center text-center pt-24 sm:pt-26 md:pt-32 px-4 sm:px-6">
          {/* soft white mask so the copy reads over the drawing's linework */}
          <div aria-hidden="true" className="absolute inset-x-0 top-16 bottom-0 -z-10 bg-[radial-gradient(closest-side,rgba(255,255,255,0.9),rgba(255,255,255,0.6)_60%,transparent)]" />
          <p className="text-xs text-[#191919]/65 font-medium">
            <span>{h.eyebrowA}</span>
            <span className="hidden min-[390px]:inline"> · </span>
            <span className="block min-[390px]:inline">{h.eyebrowB}</span>
          </p>
          <h1 className="mt-4 sm:mt-5 font-serif text-[clamp(2.25rem,11vw,3rem)] sm:text-5xl md:text-7xl lg:text-8xl leading-[1.1] tracking-tighter text-[#191919] font-normal">
            {h.titleA}
            <br />
            {h.titleB}
          </h1>
          <p className="max-w-sm sm:max-w-md mt-5 sm:mt-6 md:mt-8 text-sm md:text-base text-[#191919]/80 leading-relaxed">
            {h.lead}
          </p>
          <div className="mt-6 sm:mt-8 md:mt-10 flex flex-col items-center gap-3 sm:flex-row">
            <a
              href="#contact"
              className="px-6 sm:px-8 py-3 sm:py-3.5 bg-[#191919] text-white text-sm font-medium rounded-lg hover:bg-[#191919]/90 transition-colors duration-200"
            >
              {h.cta}
            </a>
            <Link
              to={'/building-materials'}
              className="px-6 sm:px-8 py-3 sm:py-3.5 bg-white/80 backdrop-blur-sm border border-gray-300 text-[#191919] text-sm font-medium rounded-lg hover:bg-white transition-colors duration-200"
            >
              {h.materialsLink}
            </Link>
          </div>
        </div>
      </section>

      <Projects />
      <Location />
    </>
  );
}
