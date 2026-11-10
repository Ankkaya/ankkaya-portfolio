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

const process = [
  ["01", "观察", "从真实的生活和具体的问题出发，先理解，再动手。"],
  ["02", "思考", "把复杂的需求拆开，找到最清晰、最有价值的方向。"],
  ["03", "创造", "让想法变成有温度、有秩序，也真正好用的体验。"],
];

export default function AboutPage() {
  return (
    <main className="site-shell">
      <SiteHeader />

      <section className="about-intro" aria-labelledby="about-title">
        <div>
          <p className="eyebrow"><span /> A little about me</p>
          <h1 id="about-title">关于<br /><em>我</em></h1>
        </div>
        <p className="about-lede">我是一名关注体验与表达的独立设计师，喜欢把复杂的事物变得清楚、简单，也更接近人。</p>
      </section>

      <section className="about-profile">
        <div className="portrait-card" aria-label="个人形象占位视觉">
          <span className="portrait-mark">A</span>
        </div>
        <div className="about-copy">
          <h2>设计不只是解决问题，<br /><em>也是理解世界的方式。</em></h2>
          <p>我喜欢在真实生活和具体的问题中寻找灵感，用设计把复杂的需求梳理清楚，并转化为简单、好用、有温度的体验。</p>
          <p>从品牌视觉到数字产品，我会在策略、内容和界面之间寻找平衡，让每一个细节都服务于更完整的故事。</p>
        </div>
      </section>

      <section className="process-section" aria-labelledby="process-title">
        <p className="eyebrow"><span /> How I work</p>
        <h2 id="process-title">我的方式</h2>
        <div className="process-grid">
          {process.map(([number, title, description]) => (
            <article className="process-item" key={number}>
              <span>{number}</span>
              <h3>{title}</h3>
              <p>{description}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="contact-block" aria-labelledby="contact-title">
        <h2 id="contact-title">一起做点<br /><em>有意思的事。</em></h2>
        <div className="contact-copy">
          <p>如果你有项目合作、设计咨询，或只是想交流一些想法，都欢迎联系我。</p>
          <a className="email-link" href="mailto:hello@ankkaya.me">hello@ankkaya.me ↗</a>
        </div>
      </section>

      <footer className="site-footer about-footer">
        <p>© 2026 Ankkaya</p>
        <Link href="/">返回首页 <span>↗</span></Link>
      </footer>
    </main>
  );
}
