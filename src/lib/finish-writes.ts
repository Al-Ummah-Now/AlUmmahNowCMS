/**
 * A save runs to its end even when the browser has gone. Workers stop a request the moment its client
 * disconnects (the page was closed or left right after the edit), wherever the code is by then: the row
 * could be written and what follows it (the home timeline build, the change log) never happen. waitUntil keeps the
 * invocation alive until the answer is ready. Reads are not kept: nobody is waiting for them.
 */
const READS = new Set(["GET", "HEAD", "OPTIONS"]);

export function finishWrites(request: Request, ctx: Pick<ExecutionContext, "waitUntil">, answer: Response | Promise<Response>): Promise<Response> {
   const response = Promise.resolve(answer);
   if (!READS.has(request.method)) {
      const done = () => undefined;
      ctx.waitUntil(response.then(done, done));
   }
   return response;
}
