import { BookOpen, Braces, Database, FileSearch, Layers3, ListChecks, Quote, Terminal } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { CodeBlock } from '../components/code-block';
import { MotionReveal } from '../components/motion-reveal';

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? '';

const pipeline = [
  { icon: Database, title: 'Index', description: 'Split Markdown by heading and embed searchable passages with source line ranges.', href: '/docs/retrieval/' },
  { icon: FileSearch, title: 'Retrieve', description: 'Rank passages by similarity and inspect which sections made the top results.', href: '/docs/retrieval/#search' },
  { icon: Quote, title: 'Cite', description: 'Validate each proposed quote against the passages supplied to the model.', href: '/docs/answers/#evidence' },
];

const guides = [
  { icon: Braces, title: 'Build a Next.js docs app', description: 'Index Markdown, serve a query endpoint, and render ranked passages and cited answers.', href: '/docs/nextjs/' },
  { icon: Layers3, title: 'Switch model providers', description: 'Change the generation provider while keeping a compatible embedding index.', href: '/docs/providers/' },
  { icon: ListChecks, title: 'Evaluate retrieval quality', description: 'Compare named source sections, expected facts, and abstention across runs.', href: '/docs/evaluations/' },
];

export default function HomePage() {
  return <main id="main">
    <section className="hero wrap" aria-labelledby="hero-title">
      <MotionReveal className="hero-copy">
        <h1 id="hero-title">Ask your Markdown.<br /><span>See the source.</span></h1>
        <p className="hero-description">Turn manuals, runbooks, and project docs into a searchable index. Give readers an answer and the exact lines behind it.</p>
        <div className="hero-actions">
          <Link className="button button-primary" href="/docs/"><BookOpen size={18} aria-hidden /> Read the docs</Link>
        </div>
      </MotionReveal>
      <div className="hero-visual">
        <Image className="hero-art" src={`${basePath}/images/source-trace.jpg`} alt="" fill unoptimized preload sizes="(max-width: 760px) 90vw, 48vw" />
        <div className="hero-quote">
          <span><Quote size={15} aria-hidden /> runner.md · line 11</span>
          <p>The runner retries transient failures twice…</p>
        </div>
      </div>
    </section>

    <section className="wrap home-section" aria-labelledby="workflow-title">
      <MotionReveal onScroll>
        <div className="section-heading"><h2 id="workflow-title">From Markdown to cited answers</h2>
          <p>Run each step on its own to diagnose where an answer lost its evidence.</p>
        </div>
        <div className="workflow-grid">
          {pipeline.map(({ icon: Icon, title, description, href }) => <Link key={title} className="workflow-card" href={href}>
            <Icon size={23} aria-hidden /><h3>{title}</h3><p>{description}</p>
          </Link>)}
        </div>
      </MotionReveal>
    </section>

    <section className="wrap home-section home-evidence" aria-labelledby="evidence-title">
      <div className="home-evidence-art">
        <Image src={`${basePath}/images/retrieval-passes.jpg`} alt="" fill unoptimized sizes="(max-width: 760px) 90vw, 45vw" />
      </div>
      <MotionReveal className="home-evidence-copy" onScroll>
        <h2 id="evidence-title">When retrieval misses the right section</h2>
        <p>An answer can be absent because the corpus never covered the question or because search missed the section that did. Inspect the retrieved passages before changing chunk size or switching models.</p>
        <Link className="button button-secondary" href="/docs/troubleshooting/#missing-evidence">Diagnose missing evidence</Link>
      </MotionReveal>
    </section>

    <section className="wrap home-section start-panel" aria-labelledby="start-title">
      <MotionReveal className="start-copy" onScroll>
        <Terminal size={24} aria-hidden />
        <h2 id="start-title">Run your first query locally</h2>
        <p>Install from npm in your project, set <code>OPENAI_API_KEY</code> in your shell, and ask a question about the included sample docs.</p>
        <Link className="button button-secondary" href="/docs/cli/">CLI reference</Link>
      </MotionReveal>
      <CodeBlock language="Shell" filename="Terminal" code={`npm install markdown-rag-toolkit
npx mdrag index ./node_modules/markdown-rag-toolkit/examples/docs
npx mdrag ask 'How many retries?'`} />
    </section>

    <section className="wrap home-section home-guides" aria-labelledby="guides-title">
      <MotionReveal onScroll>
        <div className="section-heading"><h2 id="guides-title">Build on the toolkit</h2></div>
        <div className="workflow-grid">
          {guides.map(({ icon: Icon, title, description, href }) => <Link key={title} className="workflow-card" href={href}>
            <Icon size={23} aria-hidden /><h3>{title}</h3><p>{description}</p>
          </Link>)}
        </div>
      </MotionReveal>
    </section>
  </main>;
}
