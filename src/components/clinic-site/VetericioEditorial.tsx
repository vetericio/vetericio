import { vetericioBrand } from "@/lib/vetericio-brand";
import { ArrowDown, ArrowRight, CalendarDays, Menu, Pause, Play } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

const mediaRoot = "/clinic-site/vetericio";
const videoDesktop = `${mediaRoot}/atendimento-abertura.mp4`;
const videoMobile = `${mediaRoot}/atendimento-abertura-mobile.mp4`;

const steps = [
  {
    title: "Escolha um horário",
    text: "Agende a visita e conte para a gente o que seu pet precisa.",
  },
  {
    title: "Receba a equipe em casa",
    text: "Avaliamos seu pet no lugar onde ele vive e explicamos os próximos passos para você.",
  },
  {
    title: "Conte com a gente no hospital",
    text: "Se o atendimento exigir estrutura hospitalar, a equipe leva seu pet e realiza o procedimento completo lá.",
  },
];

export function VetericioHeader({
  actionHref,
  brand,
  links,
}: {
  actionHref: string;
  brand: ReactNode;
  links: { href: string; label: string }[];
}) {
  const [compact, setCompact] = useState(false);
  const mobileMenu = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 64rem)");
    // Compactar quando o conteúdo alcançar a base do cabeçalho menor.
    const update = () => setCompact(window.scrollY >= (desktop.matches ? 36 : 58));
    update();
    window.addEventListener("scroll", update, { passive: true });
    desktop.addEventListener("change", update);
    return () => {
      window.removeEventListener("scroll", update);
      desktop.removeEventListener("change", update);
    };
  }, []);

  return (
    <>
      <div id="inicio" />
      <div className="pointer-events-none sticky top-0 z-40 min-h-[115px] min-[380px]:min-h-[114px] lg:min-h-[73px]">
        <header
          data-compact={compact}
          className="pointer-events-auto relative border-b border-[#092F38]/10 bg-[#FBF7F1] text-[#092F38]"
        >
          <div
            className={
              "mx-auto flex max-w-[1440px] items-center justify-between px-5 sm:px-9 " +
              (compact ? "h-14 gap-x-2 lg:h-9 lg:gap-x-4" : "flex-wrap gap-x-4")
            }
          >
            <div
              className={
                "flex min-w-0 items-center " +
                (compact
                  ? "[&_img]:w-24 min-[360px]:[&_img]:w-32 sm:[&_img]:w-40 lg:[&_img]:w-28"
                  : "min-h-[72px]")
              }
            >
              {brand}
            </div>
            <nav
              aria-label="Navegação do site"
              className={
                compact
                  ? "hidden items-center gap-x-7 text-sm font-semibold lg:flex"
                  : "order-last flex w-full flex-wrap justify-between gap-x-1 whitespace-nowrap border-t border-[#092F38]/10 text-[11px] font-semibold min-[380px]:text-xs sm:justify-center sm:gap-x-7 lg:order-none lg:w-auto lg:border-0 lg:text-sm"
              }
            >
              {links.map(({ href, label }) => (
                <a
                  key={href}
                  href={href}
                  className={
                    compact
                      ? "py-1 underline-offset-4 hover:underline"
                      : "py-3 underline-offset-4 hover:underline"
                  }
                >
                  {label}
                </a>
              ))}
            </nav>
            <a
              href={actionHref}
              className={
                "inline-flex shrink-0 items-center gap-2 rounded-full border border-[#4A1826]/40 px-3 text-xs font-semibold text-[#4A1826] hover:bg-[#4A1826] hover:text-white sm:px-5 sm:text-sm " +
                (compact ? "ml-auto min-h-9 lg:ml-0 lg:min-h-7" : "min-h-11")
              }
            >
              <CalendarDays size={16} aria-hidden="true" /> Portal do Responsável pelo Animal
            </a>
            {compact && (
              <details
                ref={mobileMenu}
                className="shrink-0 lg:hidden"
                onKeyDown={(event) => {
                  if (event.key === "Escape" && event.currentTarget.open) {
                    event.currentTarget.open = false;
                    event.currentTarget.querySelector("summary")?.focus();
                  }
                }}
              >
                <summary className="grid size-10 cursor-pointer list-none place-items-center rounded-full border border-[#092F38]/25 [&::-webkit-details-marker]:hidden">
                  <Menu size={19} aria-hidden="true" />
                  <span className="sr-only">Menu</span>
                </summary>
                <nav
                  aria-label="Navegação do site"
                  className="absolute inset-x-0 top-full max-h-[70dvh] overflow-y-auto border-b border-[#092F38]/10 bg-[#FBF7F1] px-5 py-2 shadow-md sm:px-9"
                >
                  {links.map(({ href, label }) => (
                    <a
                      key={href}
                      href={href}
                      onClick={() => mobileMenu.current?.removeAttribute("open")}
                      className="flex min-h-11 items-center text-sm font-semibold underline-offset-4 hover:underline"
                    >
                      {label}
                    </a>
                  ))}
                </nav>
              </details>
            )}
          </div>
        </header>
      </div>
    </>
  );
}

export function VetericioHero({
  title,
  description,
  actionHref,
  poster,
}: {
  title: string;
  description: string;
  actionHref: string;
  poster: string;
}) {
  const mediaRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const togglePlayback = useRef<() => void>(() => {});
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const media = mediaRef.current;
    const video = videoRef.current;
    if (!media || !video) return;

    const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const mobile = window.matchMedia("(max-width: 639px)");
    let inView = false;
    let manuallyPaused = false;
    let manuallyStarted = false;

    const play = () => {
      if (!video.getAttribute("src")) video.src = mobile.matches ? videoMobile : videoDesktop;
      void video.play().catch(() => {});
    };
    const syncPlayback = () => {
      if (inView && !manuallyPaused && (!motionPreference.matches || manuallyStarted)) play();
      else video.pause();
    };
    togglePlayback.current = () => {
      if (video.paused) {
        manuallyPaused = false;
        manuallyStarted = true;
        play();
      } else {
        manuallyPaused = true;
        video.pause();
      }
    };

    const observer = new IntersectionObserver(
      ([entry]) => {
        inView = entry.isIntersecting && entry.intersectionRatio >= 0.25;
        syncPlayback();
      },
      { threshold: 0.25 },
    );
    observer.observe(media);
    motionPreference.addEventListener("change", syncPlayback);
    return () => {
      observer.disconnect();
      motionPreference.removeEventListener("change", syncPlayback);
      video.pause();
    };
  }, []);

  return (
    <section
      id="video"
      data-clinic-section="inicio"
      aria-labelledby="vetericio-video-title"
      className="relative bg-[#092F38]"
    >
      <div
        ref={mediaRef}
        className="relative aspect-[4/3] overflow-hidden bg-[#092F38] sm:aspect-[16/9] lg:aspect-auto lg:h-[clamp(33rem,68svh,49rem)]"
      >
        <img
          src={poster}
          alt=""
          width={1600}
          height={900}
          fetchPriority="high"
          className="absolute inset-0 h-full w-full object-cover object-[55%_45%] lg:left-[25%] lg:w-3/4"
        />
        <video
          ref={videoRef}
          muted
          loop
          playsInline
          preload="none"
          aria-hidden="true"
          className={
            "absolute inset-0 h-full w-full object-cover object-center lg:left-[25%] lg:w-3/4 " +
            (started && !failed ? "opacity-100" : "opacity-0")
          }
          onPlaying={() => {
            setStarted(true);
            setPlaying(true);
          }}
          onPause={() => setPlaying(false)}
          onError={() => setFailed(true)}
        />
        <div className="pointer-events-none absolute inset-0 hidden bg-[linear-gradient(90deg,#092F38_25%,rgba(9,47,56,.94)_33%,rgba(9,47,56,.72)_45%,rgba(9,47,56,.14)_68%,transparent_84%)] lg:block" />
        {!failed && (
          <button
            type="button"
            onClick={() => togglePlayback.current()}
            aria-label={playing ? "Pausar vídeo" : "Reproduzir vídeo"}
            className="absolute bottom-4 right-4 z-20 grid size-11 place-items-center rounded-full border border-white/65 bg-[#092F38]/85 text-white hover:bg-[#092F38] sm:bottom-6 sm:right-6"
          >
            {playing ? (
              <Pause size={17} aria-hidden="true" />
            ) : (
              <Play size={17} aria-hidden="true" />
            )}
          </button>
        )}
      </div>
      <div className="relative mx-auto max-w-[1440px] px-5 py-9 sm:px-9 sm:py-12 lg:pointer-events-none lg:absolute lg:inset-0 lg:z-10 lg:flex lg:items-center lg:px-16 xl:px-24">
        <div className="max-w-xl text-[#FFFCF8] lg:pointer-events-auto">
          <h1
            id="vetericio-video-title"
            className="text-balance font-serif text-[clamp(2.5rem,6vw,4.75rem)] leading-[.99] tracking-[-.04em]"
          >
            {title}
          </h1>
          <p className="mt-5 max-w-[33rem] text-[15px] leading-7 lg:text-[17px] lg:leading-8">
            {description}
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-4">
            <a
              href={actionHref}
              className="inline-flex min-h-12 items-center gap-3 rounded-full bg-[#9B422B] px-5 text-sm font-semibold text-white hover:bg-[#7C3524] sm:px-6"
            >
              Agendar visita <ArrowRight size={17} aria-hidden="true" />
            </a>
            <a
              href="#como-funciona"
              className="inline-flex items-center gap-2 text-sm font-semibold underline decoration-current/60 underline-offset-4"
            >
              Como funciona <ArrowDown size={15} aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}

export function VetericioAbout({ actionHref }: { actionHref: string }) {
  return (
    <section id="sobre" data-clinic-section="sobre" className="bg-[#FBF7F1] text-[#092F38]">
      <div className="mx-auto grid max-w-[1600px] items-center md:grid-cols-[.42fr_.58fr]">
        <div className="px-6 py-14 text-center sm:px-12 md:py-16 lg:px-16 xl:px-20">
          <h2 className="mx-auto max-w-[27rem] text-balance font-serif text-4xl leading-[1.05] tracking-tight lg:text-5xl">
            {vetericioBrand.slogan}
          </h2>
          <p className="mx-auto mt-5 max-w-[29rem] text-base leading-8">
            O lugar onde seu pet come, dorme e brinca também conta a história da saúde dele. Em
            casa, conseguimos olhar de perto para essa rotina e conversar sobre o cuidado que faz
            sentido para vocês.
          </p>
          <a
            href={actionHref}
            className="mt-7 inline-flex min-h-11 items-center gap-2 border-b border-[#4A1826] text-sm font-semibold text-[#4A1826] hover:text-[#092F38]"
          >
            Agendar uma visita <ArrowRight size={16} aria-hidden="true" />
          </a>
        </div>
        <img
          src={vetericioBrand.photo}
          alt="Meow, um gato cinza e branco, descansando na caminha em casa"
          width={1200}
          height={900}
          loading="lazy"
          decoding="async"
          className="aspect-[5/4] h-full max-h-[620px] w-full object-cover object-center sm:aspect-[4/3] md:aspect-auto md:min-h-[420px]"
        />
      </div>
    </section>
  );
}

export function VetericioVisitSteps() {
  return (
    <section
      id="como-funciona"
      className="bg-[#4A1826] px-5 py-14 text-[#FFFCF8] sm:px-9 sm:py-20"
      aria-labelledby="vetericio-visit-steps"
    >
      <div className="mx-auto max-w-6xl">
        <h2
          id="vetericio-visit-steps"
          className="text-balance text-center font-serif text-4xl leading-tight tracking-tight sm:text-5xl"
        >
          Como funciona a visita
        </h2>
        <ol className="mt-10 grid grid-cols-1 gap-7 md:grid-cols-3 md:gap-9">
          {steps.map(({ title, text }, index) => (
            <li key={title} className="border-t border-white/30 pt-5">
              <span
                className="flex size-9 items-center justify-center rounded-full bg-[#FFFCF8] text-sm font-semibold text-[#4A1826]"
                aria-hidden="true"
              >
                {index + 1}
              </span>
              <h3 className="mt-4 text-lg font-semibold">{title}</h3>
              <p className="mt-2 max-w-[34rem] text-sm leading-7">{text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
