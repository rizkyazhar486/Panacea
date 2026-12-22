/**
 * Bring the page to its top and prove it stays there before the caller presses something in the command bar.
 *
 * html scrolls smoothly, and an earlier press (the owner's Verify button) can leave such a scroll running. One instant
 * scrollTo(0) then only wins for a moment: the page travels down again, the command bar steps aside as designed, and the
 * logout press waits for a hidden button (CI: owner logout, 1440x900). A person also waits for the page to stop.
 *
 * A page that keeps scrolling itself away from the top is a defect, not noise: this fails and names the positions seen.
 */
export async function settleAtTop(page, { quietFrames = 30, limitMs = 15000 } = {}) {
  const { quiet, movedTo } = await page.evaluate(async ([frames, limit]) => {
    const movedTo = []
    let quiet = 0
    window.scrollTo({ top: 0, behavior: 'instant' })
    const end = performance.now() + limit
    while (quiet < frames && performance.now() < end) {
      await new Promise((next) => requestAnimationFrame(next))
      if (window.scrollY > 0) {
        movedTo.push(Math.round(window.scrollY))
        window.scrollTo({ top: 0, behavior: 'instant' })
        quiet = 0
      } else quiet += 1
    }
    return { quiet, movedTo }
  }, [quietFrames, limitMs])
  if (movedTo.length) console.log(`settleAtTop: the page moved after the jump to the top, y = ${movedTo.slice(0, 12).join(', ')}`)
  if (quiet < quietFrames) throw new Error(`the page keeps scrolling away from the top: y = ${movedTo.slice(0, 12).join(', ')}`)
}
