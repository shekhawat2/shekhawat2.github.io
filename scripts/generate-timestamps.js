const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const matter = require('gray-matter');

function formatTimestamp(input) {
  const date = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(date.getTime())) {
    return new Date().toISOString();
  }
  return date.toISOString();
}

function getLatestTimestamp(timestamp1, timestamp2) {
  if (!timestamp1) return timestamp2;
  if (!timestamp2) return timestamp1;
  const date1 = new Date(timestamp1);
  const date2 = new Date(timestamp2);
  return date1 > date2 ? timestamp1 : timestamp2;
}

function getGitTimestamp(relativePath) {
  try {
    const output = execSync(`git log -1 --format=%cI -- "${relativePath}"`, {
      cwd: process.cwd(),
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString()
      .trim();
    return output ? formatTimestamp(output) : undefined;
  } catch {
    return undefined;
  }
}

function getDirectoryLatestTimestamp(dirPath) {
  try {
    if (!fs.existsSync(dirPath)) return undefined;

    const files = fs.readdirSync(dirPath);
    let latestTimestamp = undefined;

    files.forEach(file => {
      const filePath = path.join(dirPath, file);
      const relativeFilePath = path.relative(process.cwd(), filePath);
      const gitDate = getGitTimestamp(relativeFilePath);
      if (gitDate) {
        latestTimestamp = getLatestTimestamp(latestTimestamp, gitDate);
      }
    });

    return latestTimestamp;
  } catch {
    return undefined;
  }
}

function getPageTimestamp(filePath) {
  try {
    const fullPath = path.join(process.cwd(), filePath);
    const content = fs.readFileSync(fullPath, 'utf-8');

    if (filePath.endsWith('.mdx')) {
      const { data } = matter(content);
      const frontmatterDate = data.lastUpdated || data.date;
      if (frontmatterDate) {
        return formatTimestamp(frontmatterDate);
      }
    } else {
      const match = content.match(/export\s+const\s+lastUpdated\s*=\s*['"](.+?)['"]/);
      if (match?.[1]) {
        return formatTimestamp(match[1]);
      }
    }

    const gitDate = getGitTimestamp(filePath);
    if (gitDate) {
      return gitDate;
    }

    const stat = fs.statSync(fullPath);
    return formatTimestamp(stat.mtime);
  } catch {
    return formatTimestamp(new Date());
  }
}

function generateTimestamps() {
  const timestamps = {
    '/': getPageTimestamp('src/app/page.tsx'),
    '/about': getPageTimestamp('src/app/about/page.tsx'),
    '/articles': getPageTimestamp('src/app/articles/page.tsx'),
    '/content': (() => {
      const pageTime = getPageTimestamp('src/app/content/page.tsx');
      const booksTime = getDirectoryLatestTimestamp(path.join(process.cwd(), 'public/files/books'));
      const formatsTime = getDirectoryLatestTimestamp(path.join(process.cwd(), 'public/files/formats'));
      let latest = pageTime;
      latest = getLatestTimestamp(latest, booksTime);
      latest = getLatestTimestamp(latest, formatsTime);
      return latest;
    })(),
    '/gdrive': getPageTimestamp('src/app/gdrive/page.tsx'),
    '/guidelines': getPageTimestamp('src/app/guidelines/page.tsx'),
    '/player': getPageTimestamp('src/app/player/page.tsx'),
    '/sna2025': getPageTimestamp('src/app/sna2025/page.tsx'),
  };

  // Add article pages
  const articlesDir = path.join(process.cwd(), 'src/app/articles');
  if (fs.existsSync(articlesDir)) {
    const articleFiles = fs.readdirSync(articlesDir).filter(file => file.endsWith('.mdx'));
    articleFiles.forEach(file => {
      const slug = file.replace(/\.mdx$/, '');
      timestamps[`/articles/${slug}`] = getPageTimestamp(`src/app/articles/${file}`);
    });
  }

  // Add article subdirectory pages
  const articleSubdirs = [
    'fifth-pay-commission-calculator',
    'sixth-pay-commission-calculator',
    'seventh-pay-commission-calculator',
    'gratuity-calculator',
    'service-length-calculator',
    'sas-jra-list',
  ];

  articleSubdirs.forEach(subdir => {
    const pagePath = `src/app/articles/${subdir}/page.tsx`;
    if (fs.existsSync(path.join(process.cwd(), pagePath))) {
      timestamps[`/articles/${subdir}`] = getPageTimestamp(pagePath);
    }
  });

  return timestamps;
}

// Generate and save timestamps
const timestamps = generateTimestamps();
const outputPath = path.join(process.cwd(), 'src/lib/timestamps.json');
fs.writeFileSync(outputPath, JSON.stringify(timestamps, null, 2));

console.log('✅ Generated timestamps for', Object.keys(timestamps).length, 'pages');
