/** @type {import('@docusaurus/types').Config} */
module.exports = {
  title: 'Finance Lab',
  url: 'https://finance-lab-project.github.io',
  baseUrl: '/docs/',
  trailingSlash: true,
  onBrokenLinks: 'throw',
  markdown: {
    mermaid: true,
    hooks: {onBrokenMarkdownLinks: 'throw'},
  },
  themes: ['@docusaurus/theme-mermaid'],
  presets: [['classic', {
    docs: {routeBasePath: '/', sidebarPath: false},
    blog: false,
    pages: false,
  }]],
};
