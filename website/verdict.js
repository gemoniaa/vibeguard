// The launch answer. It only says what the check saw: it never promises that an app is safe.
export function verdict(summary, areas) {
  const serious = summary.CRITICAL + summary.HIGH;
  const smaller = summary.total - serious;
  const unchecked = areas.filter((a) => a.status === "NOT VERIFIED").length;
  const gaps = unchecked ? `${unchecked} of ${areas.length} areas could not be fully checked` : "Automatic checks can miss things";
  if (serious) {
    return { serious, title: "Not ready to launch", detail: `Fix ${serious === 1 ? "this problem" : `these ${serious} problems`} first. ${summary.CRITICAL} urgent. ${gaps}.` };
  }
  return { serious, title: "No serious problem found", detail: `${smaller ? `${smaller} smaller ${smaller === 1 ? "item" : "items"} to look at. ` : ""}${gaps}, so this is not a guarantee.` };
}
