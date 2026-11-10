import Link from "next/link";

const projects = [
  {
    number: "01",
    title: "城市漫游",
    type: "品牌体验 · 2025",
    description: "为城市探索者设计的一套轻量、清晰的出行体验。",
    cover: "cover-blue",
  },
  {
    number: "02",
    title: "慢下来",
    type: "数字产品 · 2024",
    description: "把日常记录做成一种更有温度的自我观察。",
    cover: "cover-sand",
  },
  {
    number: "03",
    title: "边界之外",
    type: "视觉实验 · 2024",
    description: "关于空间、秩序和自由的一次图像研究。",
    cover: "cover-coral",
  },
];

function SiteHeader() {
  return (
    <header className="site-header">
      <Link className="wordmark" href="/" aria-label="返回首页">
        Ankkaya<span className="wordmark-dot">.</span>
      </Link>
      <nav className="site-nav" aria-label="主导航">
        <Link className="nav-link nav-link-active" href="/">首页</Link>
        <Link className="nav-link" href="/about">关于我</Link>
      </nav>
    </header>
  );
}

function HeroGraphic() {
  return (
    <div className="hero-graphic" aria-label="蓝色几何与肖像构成">
      <div className="hero-arc" />
      <div className="hero-coral-block" />
      <div className="portrait-panel">
        <svg viewBox="0 0 260 360" role="presentation" aria-hidden="true">
          <rect width="260" height="360" fill="#d9d4cb" />
          <path d="M40 360c9-84 39-127 94-127s86 43 96 127H40Z" fill="#22252d" />
          <ellipse cx="136" cy="145" rx="60" ry="74" fill="#b7aaa0" />
          <path d="M78 143c2-62 27-99 74-99 41 0 69 30 71 79-16-20-42-36-74-32-25 3-48 22-71 52Z" fill="#25262b" />
          <path d="M97 161c20 9 42 10 67-3" fill="none" stroke="#4e4a4a" strokeWidth="4" strokeLinecap="round" />
          <path d="M83 239c28 20 70 25 108 4" fill="none" stroke="#34333a" strokeWidth="8" strokeLinecap="round" />
          <circle cx="99" cy="155" r="4" fill="#302e31" />
          <circle cx="166" cy="155" r="4" fill="#302e31" />
        </svg>
      </div>
      <div className="hero-card" aria-hidden="true"><span>↗</span></div>
    </div>
  );
}

export default function Home() {
  return (
    <main className="site-shell">
      <SiteHeader />

      <section className="hero-section" aria-labelledby="hero-title">
        <div className="hero-copy">
          <h1 id="hero-title">你好，我是 <em>Ankkaya</em></h1>
          <p className="hero-lede">把复杂的问题，做成清晰的体验。</p>
          <div className="hero-rule" aria-hidden="true" />
        </div>
        <HeroGraphic />
      </section>

      <section className="work-section" id="work" aria-labelledby="work-title">
        <div className="section-heading">
          <h2 id="work-title">精选作品</h2>
        </div>

        <div className="project-grid">
          {projects.map((project) => (
            <article className="project-card" key={project.number}>
              <div className={`project-cover ${project.cover}`}>
                <span className="project-index">{project.number}</span>
                <span className="project-shape project-shape-main" />
                <span className="project-shape project-shape-small" />
                <span className="project-cover-word">{project.title}</span>
              </div>
              <div className="project-meta">
                <div>
                  <h3>{project.title}</h3>
                  <p>{project.type}</p>
                </div>
                <span className="project-arrow" aria-hidden="true">↗</span>
              </div>
              <p className="project-description">{project.description}</p>
            </article>
          ))}
        </div>
      </section>

      <footer className="site-footer">
        <p>© 2026 Ankkaya</p>
        <a href="mailto:hello@ankkaya.me">hello@ankkaya.me <span>↗</span></a>
      </footer>
    </main>
  );
}
