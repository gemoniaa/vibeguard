import { Smartphone } from 'lucide-react';

/** Not built yet, and it says so. */
export default function PhoneSoon() {
  return (
    <div className="soon-line">
      <Smartphone size={18} strokeWidth={1.6} aria-hidden />
      <p><strong>Get notifications on your phone.</strong> <span className="muted">Coming soon with the VibeGuard mobile app.</span></p>
    </div>
  );
}
