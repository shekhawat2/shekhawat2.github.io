import fs from 'fs';
import path from 'path';
import matter from 'gray-matter';

const MDX_DIR = path.join(process.cwd(), 'src/app/articles');

// Articles manifest with metadata for ordering and visibility
const ARTICLES_MANIFEST = [
  {
    slug: 'rajasthan-travel-allowance-rules',
    title: 'Rajasthan Travel Allowance Rules, 1971',
    order: 1,
    hidden: false,
    showOnHomepage: true,
    type: 'mdx',
  },
  {
    slug: 'rajasthan-joining-time-rules',
    title: 'Rajasthan Civil Services (Joining Time) Rules, 1981',
    order: 2,
    hidden: false,
    showOnHomepage: true,
    type: 'mdx',
  },
  {
    slug: 'pension-rules',
    title: 'Rajasthan Civil Services (Pension) Rules, 1996',
    order: 3,
    hidden: false,
    showOnHomepage: true,
    type: 'page',
  },
  {
    slug: 'service-length-calculator',
    title: 'Service Length Calculator',
    order: 4,
    hidden: false,
    showOnHomepage: true,
    type: 'page',
  },
  {
    slug: 'gratuity-calculator',
    title: 'Gratuity and Pension Calculator',
    order: 5,
    hidden: false,
    showOnHomepage: true,
    type: 'page',
  },
  {
    slug: 'sas-jra-list',
    title: 'List of Subordinate Accounts Services Officials (Jr.Accountants)',
    order: 6,
    hidden: false,
    showOnHomepage: true,
    type: 'page',
  },
  {
    slug: 'fifth-pay-commission-calculator',
    title: 'Fifth Pay Commission Calculator',
    order: 7,
    hidden: false,
    showOnHomepage: true,
    type: 'page',
  },
  {
    slug: 'sixth-pay-commission-calculator',
    title: 'Sixth Pay Commission Calculator',
    order: 8,
    hidden: false,
    showOnHomepage: true,
    type: 'page',
  },
  {
    slug: 'seventh-pay-commission-calculator',
    title: 'Seventh Pay Commission Calculator',
    order: 9,
    hidden: false,
    showOnHomepage: true,
    type: 'page',
  },
  {
    slug: 'rajasthan-finance-rules',
    title: 'Finance Rules',
    order: 100,
    hidden: true,
    showOnHomepage: false,
    type: 'mdx',
  },
  {
    slug: 'rsas-rajasthan-accounts-service',
    title: 'RSAS',
    order: 101,
    hidden: true,
    showOnHomepage: false,
    type: 'mdx',
  },
  {
    slug: 'treasury-admin-report-2025-26',
    title: 'Treasury Admin Report',
    order: 102,
    hidden: true,
    showOnHomepage: false,
    type: 'mdx',
  },
];

export function getAllArticles() {
  return ARTICLES_MANIFEST.map(item => {
    if (item.type === 'mdx') {
      const filePath = path.join(MDX_DIR, `${item.slug}.mdx`);
      if (fs.existsSync(filePath)) {
        const fileContent = fs.readFileSync(filePath, 'utf-8');
        const { data } = matter(fileContent);
        return {
          ...item,
          title: data.title || item.title,
        };
      }
    }
    return item;
  }).sort((a, b) => a.order - b.order);
}

export function getHomepageArticles() {
  return getAllArticles().filter(article => article.showOnHomepage);
}
