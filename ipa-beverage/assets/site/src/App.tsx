import { useRef, type CSSProperties } from "react";
import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import site from "../site.json";
import { createTour } from "./tour";

gsap.registerPlugin(ScrollTrigger, useGSAP);

const assets: Record<string, { file: string; alt: string }> = site.assets;
const url = (key: string) => `${import.meta.env.BASE_URL}${assets[key].file}`;
const [poster, story, mouthfeel, flavor, lineup, pairing] = site.stations;
const hero = site.assets.hero;
const palette = {
  "--paper": site.palette.paper,
  "--paper-deep": site.palette.paperDeep,
  "--ink": site.palette.ink,
  "--accent": site.palette.accent,
  "--bottle-ratio": hero.width / hero.height,
  "--pair-x": `${site.pairingBottle.left}%`,
  "--pair-bottom": `${site.pairingBottle.bottom}%`,
  "--pair-height": `${site.pairingBottle.height}%`,
} as CSSProperties;

function Photo({ asset, className }: { asset: string; className?: string }) {
  return <img className={className} src={url(asset)} alt={assets[asset].alt} decoding="async" />;
}

function Heading({ lines }: { lines: string[] }) {
  return lines.map((line) => <span key={line}>{line}</span>);
}

function App() {
  const appRef = useRef<HTMLDivElement>(null);
  const toggle = useRef<() => void>(() => {});
  const restart = useRef<() => void>(() => {});

  useGSAP(() => {
    const app = appRef.current!;
    const tour = createTour(app, site.stations);
    toggle.current = tour.toggle;
    restart.current = tour.restart;
    return tour.dispose;
  }, { scope: appRef });

  return (
    <div className="app" style={palette} ref={appRef} data-tour-state="idle">
      <header className="site-header">
        <a className="brand" href="#poster">
          <strong>{site.brand.name}</strong>
          <span>{site.brand.category}</span>
        </a>
        <a className="button lineup-link" href="#lineup">{lineup.eyebrow}</a>
      </header>

      <aside className="side-rail" aria-label="Tour controls">
        <div className="tour-controls">
          <button className="tour-button" type="button" onClick={() => toggle.current()} aria-label="Play tour" aria-pressed="false"><span aria-hidden="true">▶</span></button>
          <button className="restart-button" type="button" onClick={() => restart.current()} aria-label="Restart tour"><span aria-hidden="true">↻</span></button>
        </div>
        <nav aria-label="Tour stops">
          {site.stations.map((station, index) => (
            <a key={station.id} href={`#${station.id}`} aria-label={station.label} title={station.label} aria-current={index === 0 ? "step" : undefined}>
              {String(index + 1).padStart(2, "0")}
            </a>
          ))}
        </nav>
      </aside>

      <div className="product-image-layer">
        <div className="float-anchor" aria-hidden="true" />
        <img data-moving-bottle className="floating-bottle" src={url("hero")} alt={hero.alt} width={hero.width} height={hero.height} />
      </div>
      <div className="loop-wash" aria-hidden="true" />
      <div className="media-warning" role="status" hidden>Some images could not load. You can still browse all six stops.</div>
      <main>
        <section className="product-hero" id={poster.id} data-scene={poster.id} aria-labelledby="poster-title">
          <div className="hero-inner">
            <h1 className="hero-title" id="poster-title"><Heading lines={poster.title} /></h1>
            <div className="poster-caption">
              <span className="eyebrow">{poster.eyebrow}</span>
              <p>{poster.copy}</p>
            </div>
            <a href="#story" className="poster-next">Explore {site.brand.product} <span aria-hidden="true">↓</span></a>
          </div>
        </section>

        <section className="story-section" id={story.id} data-scene={story.id} aria-labelledby="story-title">
          <div className="story-copy">
            <span className="eyebrow">{story.eyebrow}</span>
            <h2 className="story-title" id="story-title"><Heading lines={story.title} /></h2>
            <p>{story.copy}</p>
          </div>
          <dl className="hero-specs">
            {story.specs!.map((spec) => <div key={spec.label}><dt>{spec.label}</dt><dd>{spec.value}</dd></div>)}
          </dl>
        </section>

        <section className="mouthfeels-section" id={mouthfeel.id} data-scene={mouthfeel.id} aria-labelledby="mouthfeel-title">
          <h2 className="section-word" id="mouthfeel-title"><Heading lines={mouthfeel.title} /></h2>
          <div className="mouthfeels-grid">
            <figure className="pour-block"><Photo asset="pour" /><figcaption>{mouthfeel.caption}</figcaption></figure>
            <div className="style-copy"><span className="eyebrow">{mouthfeel.eyebrow}</span><p>{mouthfeel.copy}</p></div>
          </div>
        </section>

        <section className="flavor-section" id={flavor.id} data-scene={flavor.id} aria-labelledby="flavor-title">
          <div className="flavor-heading"><span className="eyebrow">{flavor.eyebrow}</span><h2 id="flavor-title"><Heading lines={flavor.title} /></h2><p>{flavor.copy}</p></div>
          {flavor.notes!.map((note, index) => (
            <figure className={`flavor-splat flavor-${index + 1}`} data-flavor-note key={note.asset}>
              <Photo asset={note.asset} />
              <figcaption><h3>{note.title}</h3><p>{note.copy}</p></figcaption>
            </figure>
          ))}
          <div className="glass-crop"><Photo asset="glass" /></div>
        </section>

        <section className="availability-section" id={lineup.id} data-scene={lineup.id} aria-labelledby="lineup-title">
          <div className="availability-heading">
            <span className="eyebrow">{lineup.eyebrow}</span><h2 id="lineup-title"><Heading lines={lineup.title} /></h2><p>{lineup.copy}</p>
          </div>
          <div className="package-lineup">
            <ul className="pack-rows">
              <li className="pack-item">
                <div className="lineup-bottle-slot" data-slot="lineup"><Photo asset="hero" className="bottle-fallback" /></div>
                <div><strong>{lineup.package!.label}</strong><small>{lineup.package!.detail}</small></div>
              </li>
              {lineup.additional!.map((pack: { asset: string; label: string; detail: string }) => (
                <li className="pack-item" key={pack.asset}>
                  <div className="additional-pack"><Photo asset={pack.asset} /></div>
                  <div><strong>{pack.label}</strong><small>{pack.detail}</small></div>
                </li>
              ))}
            </ul>
            {lineup.detail && <figure className="pack-detail"><Photo asset={lineup.detail.asset} /><figcaption>{lineup.detail.caption}</figcaption></figure>}
          </div>
        </section>

        <section className="recipe-section" id={pairing.id} data-scene={pairing.id} aria-labelledby="pairing-title">
          <div className="recipe-image">
            <Photo asset="pairing" className="pairing-photo" />
            <div className="pairing-bottle-slot" data-slot="pairing"><Photo asset="hero" className="bottle-fallback" /></div>
          </div>
          <div className="recipe-copy">
            <span className="eyebrow">{pairing.eyebrow}</span>
            <h2 id="pairing-title"><Heading lines={pairing.title} /></h2>
            <p>{pairing.copy}</p>
            <a href="#poster" className="button back-link">Back to the poster ↑</a>
          </div>
          <footer>{site.brand.note}</footer>
        </section>
      </main>
    </div>
  );
}

export default App;
