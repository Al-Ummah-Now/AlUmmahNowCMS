/** The date field shows the same day as the time beside it: both in the reader's zone (owner report 2026-12-22). */
import { describe, expect, it } from "vitest";
import { initTimeline } from "../../src/admin/client/timeline.ts";
import { toLocalInput } from "../../src/admin/client/time.ts";

describe("timeline date field", () => {
   it("shows the day in the reader's zone, not the UTC day the server wrote", () => {
      // Two times 23 h apart around UTC midnight: in any zone but UTC, at least one has another UTC day.
      for (const iso of ["2026-12-21T00:30:00.000Z", "2026-12-21T23:30:00.000Z"]) {
         document.body.innerHTML = `<script type="application/json" id="i18n">{}</script><div data-timeline><ul><li data-key="v1"><input type="date" data-entry-field="entry_date" value="1999-01-01" data-iso="${iso}"></li></ul></div>`;
         initTimeline();
         expect(document.querySelector("input")!.value).toBe(toLocalInput(new Date(iso)).slice(0, 10));
      }
   });
});
