import { describe, expect, it } from "vitest";
import { finishWrites } from "../../src/lib/finish-writes.ts";

const run = (method: string, answer: Response | Promise<Response>) => {
   const kept: Promise<unknown>[] = [];
   const res = finishWrites(new Request("https://cms.test/x", { method }), { waitUntil: (p) => void kept.push(p) }, answer);
   return { kept, res };
};

describe("a save finishes even when its page is closed", () => {
   it("keeps the invocation alive until a write has answered", async () => {
      for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
         let finish!: (r: Response) => void;
         const { kept, res } = run(method, new Promise<Response>((r) => (finish = r)));
         expect(kept, method).toHaveLength(1);
         let ended = false;
         void kept[0].then(() => (ended = true));
         await Promise.resolve();
         expect(ended).toBe(false);
         finish(new Response("ok"));
         await kept[0];
         expect(await (await res).text()).toBe("ok");
      }
   });

   it("does not keep reads", () => {
      for (const method of ["GET", "HEAD", "OPTIONS"]) expect(run(method, new Response(null)).kept, method).toHaveLength(0);
   });

   it("a failed write is still the caller's error, not an unhandled one", async () => {
      const { kept, res } = run("POST", Promise.reject(new Error("no")));
      await expect(res).rejects.toThrow("no");
      await expect(kept[0]).resolves.toBeUndefined();
   });
});
