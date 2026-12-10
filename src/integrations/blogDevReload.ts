import path from "node:path";
import type { AstroIntegration } from "astro";
import { refreshBlogAssets } from "../core/blog/posts";

const blogDirectory = path.resolve("content/blog");
const settleMs = 100;

/**
 * Blog posts are read from disk with `fs`, so Vite never learns that pages depend
 * on content/blog and Astro keeps serving the getStaticPaths() result cached at
 * startup. In dev, watch the folder ourselves: refresh public/blog-assets, send the
 * same `astro:content-changed` event content collections use to clear that cache,
 * then reload the browser.
 */
export function blogDevReload(): AstroIntegration {
  return {
    name: "blog-dev-reload",
    hooks: {
      "astro:server:setup": ({ server, logger }) => {
        let timer: NodeJS.Timeout | undefined;
        let queue = Promise.resolve();
        const changed = new Set<string>();

        const reload = async () => {
          const files = [...changed].join(", ");
          changed.clear();
          try {
            await refreshBlogAssets();
          } catch (error) {
            logger.error(`Could not refresh blog assets: ${error instanceof Error ? error.message : String(error)}`);
          }
          for (const environment of Object.values(server.environments)) {
            if (environment.name !== "client") environment.hot.send("astro:content-changed", {});
          }
          server.environments.client.hot.send({ type: "full-reload", path: "*" });
          logger.info(`${files} changed, reloading`);
        };

        server.watcher.add(blogDirectory);
        server.watcher.on("all", (_event, file) => {
          if (!path.resolve(file).startsWith(blogDirectory + path.sep)) return;
          changed.add(path.relative(blogDirectory, file));
          // Editors often save in several steps (write, rename, chmod); act once they settle.
          clearTimeout(timer);
          timer = setTimeout(() => {
            queue = queue.then(reload);
          }, settleMs);
        });
      }
    }
  };
}
