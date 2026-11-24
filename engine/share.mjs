// Spoiler-free share line (PRD 5.4). Names no verdict, no trap, no truth. Pure arithmetic, safe in the browser.
// callPts 0..70, catchPts 0..30. Call line: round(5 x call / 70) filled of 5. Catch line: catch / 15 filled of 2.
export function shareLine(dayNo, callPts, catchPts, url = 'https://shiporwait.wo0.dev') {
  const tiles = (filled, total) => '■'.repeat(filled) + '□'.repeat(total - filled);
  const total = callPts + catchPts;
  return [`Ship or Wait #${dayNo}  ${total}/100`, `${tiles(Math.round((5 * callPts) / 70), 5)}  call`, `${tiles(Math.round(catchPts / 15), 2)}  catch`, url].join('\n');
}
