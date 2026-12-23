import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import type { IncomingMessage, ServerResponse } from 'http';
import path from 'path';
import { defineConfig, type Plugin } from 'vite';

const APK_ROUTES = new Set([
  '/app-debug.apk',
  '/download/app-debug.apk',
  '/MBA-TRADER-debug.apk',
  '/download/MBA-TRADER-debug.apk',
]);

const SOURCE_ZIP_ROUTES = new Set([
  '/MBA_TRADER_GALLERY_COMPLETE_SOURCE.zip',
  '/download/MBA_TRADER_GALLERY_COMPLETE_SOURCE.zip',
  '/MBA-TRADER-android-source.zip',
  '/download/MBA-TRADER-android-source.zip',
]);

function streamBinaryFile(
  req: IncomingMessage,
  res: ServerResponse,
  filePath: string,
  contentType: string,
  downloadName: string,
) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.end('Method Not Allowed');
    return;
  }
  if (!fs.existsSync(filePath)) {
    res.statusCode = 404;
    res.end(`${downloadName} not found`);
    return;
  }

  const stat = fs.statSync(filePath);
  const totalSize = stat.size;
  const rangeHeader = req.headers.range;

  res.setHeader('Content-Type', contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (rangeHeader) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader);
    if (!match) {
      res.statusCode = 416;
      res.setHeader('Content-Range', `bytes */${totalSize}`);
      res.end();
      return;
    }
    const start = match[1] ? Number.parseInt(match[1], 10) : 0;
    const end = match[2] ? Number.parseInt(match[2], 10) : totalSize - 1;
    if (
      Number.isNaN(start) ||
      Number.isNaN(end) ||
      start < 0 ||
      end >= totalSize ||
      start > end
    ) {
      res.statusCode = 416;
      res.setHeader('Content-Range', `bytes */${totalSize}`);
      res.end();
      return;
    }

    res.statusCode = 206;
    res.setHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`);
    res.setHeader('Content-Length', String(end - start + 1));
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(filePath, { start, end }).pipe(res);
    return;
  }

  res.statusCode = 200;
  res.setHeader('Content-Length', String(totalSize));
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  fs.createReadStream(filePath).pipe(res);
}

function serveCompiledApkPlugin(): Plugin {
  const apkPath = path.resolve(__dirname, '.build-outputs/app-debug.apk');
  const sourceZipPath = path.resolve(
    __dirname,
    '.build-outputs/MBA_TRADER_GALLERY_COMPLETE_SOURCE.zip',
  );

  const apkMiddleware = (
    req: IncomingMessage,
    res: ServerResponse,
    next: () => void,
  ) => {
    const reqPath = (req.url || '/').split('?')[0];
    if (APK_ROUTES.has(reqPath)) {
      return streamBinaryFile(
        req,
        res,
        apkPath,
        'application/vnd.android.package-archive',
        'MBA-TRADER-debug.apk',
      );
    }
    if (SOURCE_ZIP_ROUTES.has(reqPath)) {
      return streamBinaryFile(
        req,
        res,
        sourceZipPath,
        'application/zip',
        'MBA_TRADER_GALLERY_COMPLETE_SOURCE.zip',
      );
    }
    return next();
  };

  return {
    name: 'serve-compiled-apk',
    configureServer(server) {
      server.middlewares.use(apkMiddleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(apkMiddleware);
    },
    closeBundle(error?: Error) {
      if (error) {
        return;
      }
      const distDir = path.resolve(__dirname, 'dist');
      if (!fs.existsSync(distDir)) {
        return;
      }
      const downloadDir = path.join(distDir, 'download');
      fs.mkdirSync(downloadDir, { recursive: true });
      if (fs.existsSync(apkPath)) {
        fs.copyFileSync(apkPath, path.join(distDir, 'app-debug.apk'));
        fs.copyFileSync(apkPath, path.join(distDir, 'MBA-TRADER-debug.apk'));
        fs.copyFileSync(apkPath, path.join(downloadDir, 'app-debug.apk'));
      }
      if (fs.existsSync(sourceZipPath)) {
        fs.copyFileSync(
          sourceZipPath,
          path.join(distDir, 'MBA_TRADER_GALLERY_COMPLETE_SOURCE.zip'),
        );
        fs.copyFileSync(
          sourceZipPath,
          path.join(downloadDir, 'MBA_TRADER_GALLERY_COMPLETE_SOURCE.zip'),
        );
      }
    },
  };
}

export default defineConfig({
  plugins: [serveCompiledApkPlugin(), react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
  server: {
    port: 3000,
    host: '0.0.0.0',
    hmr: process.env.DISABLE_HMR !== 'true',
    watch: process.env.DISABLE_HMR === 'true' ? null : {},
  },
});
