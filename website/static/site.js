const KEY = 'vg-cookie-choice';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
const banner = document.querySelector('.cookie');
if (banner) {
  const save = (analytics) => {
    try { localStorage.setItem(KEY, JSON.stringify({ analytics, date: new Date().toISOString(), version: banner.dataset.version })); } catch { /* choice lasts for this page only */ }
    banner.hidden = true;
  };
  banner.hidden = read()?.version === banner.dataset.version;
  banner.querySelector('[data-c="accept"]').onclick = () => save(true);
  banner.querySelector('[data-c="reject"]').onclick = () => save(false);
  banner.querySelector('[data-c="choose"]').onclick = () => { banner.querySelector('.options').hidden = false; };
  banner.querySelector('[data-c="save"]').onclick = () => save(banner.querySelector('#analytics').checked);
  document.querySelector('[data-c="reopen"]')?.addEventListener('click', () => { banner.hidden = false; });
}
// No analytics script exists. If one is added, load it only when read()?.analytics === true.
const form = document.querySelector('form[data-file]');
form?.addEventListener('submit', (e) => {
  e.preventDefault();
  const text = [...new FormData(form)].map(([k, v]) => `${k}: ${v}`).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  a.download = form.dataset.file;
  a.click();
  form.querySelector('[role="status"]').textContent = 'Saved as a file. Send it to the address above: nothing has been submitted yet.';
});
const dl = document.querySelector('a[data-download]');
dl?.addEventListener('click', () => setTimeout(() => { location.href = 'thank-you.html'; }, 600));
