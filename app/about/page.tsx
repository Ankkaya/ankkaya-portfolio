import Link from "next/link";

function SiteHeader() {
  return (
    <header className="site-header">
      <Link className="wordmark" href="/" aria-label="返回首页">
        Ankkaya<span className="wordmark-dot">.</span>
      </Link>
      <nav className="site-nav" aria-label="主导航">
        <Link className="nav-link" href="/">首页</Link>
        <Link className="nav-link nav-link-active" href="/about">关于我</Link>
      </nav>
    </header>
  );
}

const socials = [
  ["01", "Instagram", "@ankkaya", "https://www.instagram.com/"],
  ["02", "Behance", "Ankkaya", "https://www.behance.net/"],
  ["03", "GitHub", "Ankkaya", "https://github.com/"],
  ["04", "小红书", "Ankkaya", "https://www.xiaohongshu.com/"],
];

export default function AboutPage() {
  return (
    <main className="site-shell">
      <SiteHeader />

      <section className="about-page-hero" aria-labelledby="about-title">
        <div className="about-page-copy">
          <p className="eyebrow"><span /> About me</p>
          <h1 id="about-title">关于<em>我</em></h1>
          <p className="about-lede">我是 Ankkaya，一名关注体验、视觉与表达的独立设计师。</p>
          <div className="about-bio">
            <p>我喜欢从真实的问题出发，把复杂的需求梳理清楚，再将它变成简单、好用且有温度的体验。</p>
            <p>在品牌、数字产品与内容之间工作，持续寻找秩序与个性之间恰到好处的平衡。</p>
          </div>
        </div>
        <div className="about-portrait" aria-label="Ankkaya 的抽象肖像">
          <div className="about-portrait-arc" />
          <div className="about-portrait-coral" />
          <div className="about-portrait-panel">
            <svg viewBox="0 0 320 430" role="img" aria-label="抽象人物肖像">
              <rect width="320" height="430" fill="#d9d4cb" />
              <path d="M52 430c5-84 43-133 101-148 73-19 126 24 144 148H52Z" fill="#24242a" />
              <path d="M126 218c-2-32 5-66 34-82 38-22 83 2 92 40 8 36-5 87-37 108-34 22-87-5-89-66Z" fill="#9b765f" />
              <path d="M129 171c9-47 58-76 103-47 20 13 31 33 27 62-18-20-40-33-66-37-20-3-42 8-64 22Z" fill="#202128" />
              <path d="M215 197c-4 43-25 80-61 89 22 10 52 2 67-21 12-20 16-51 8-73Z" fill="#765b4b" opacity=".55" />
              <circle cx="206" cy="205" r="4" fill="#202128" />
              <path d="M194 240c10 5 20 5 28 0" fill="none" stroke="#202128" strokeWidth="3" strokeLinecap="round" />
              <path d="M102 431c5-96 39-139 97-145l36 144H102Z" fill="#30333b" opacity=".55" />
              <circle cx="226" cy="253" r="14" fill="none" stroke="#e7e0d5" strokeWidth="3" />
            </svg>
          </div>
          <span className="about-portrait-mark">A</span>
        </div>
      </section>

      <section className="social-section" aria-labelledby="social-title">
        <div className="social-heading">
          <p className="eyebrow"><span /> Find me online</p>
          <h2 id="social-title">常用<br /><em>平台</em></h2>
        </div>
        <div className="social-list">
          {socials.map(([number, platform, handle, href]) => (
            <a className="social-link" href={href} target="_blank" rel="noreferrer" key={platform}>
              <span className="social-number">{number}</span>
              <span className="social-name">{platform}</span>
              <span className="social-handle">{handle}</span>
              <span className="social-arrow" aria-hidden="true">↗</span>
            </a>
          ))}
        </div>
      </section>
    </main>
  );
}
