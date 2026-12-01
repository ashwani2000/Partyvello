import { Sparkles } from 'lucide-react';
import newYearBanner from '../assets/new-year-banner.svg';

export default function NewYearSaleCard() {
  return (
    <section className="container new-year-sale-section" aria-labelledby="new-year-sale-title">
      <div className="new-year-sale-card">
        <img
          className="new-year-sale-image"
          src={newYearBanner}
          alt="Fireworks above a city beside a clock at midnight"
        />
        <div className="new-year-sale-copy">
          <span className="new-year-sale-eyebrow"><Sparkles size={16} /> A fresh year, a fresh reason to celebrate</span>
          <h2 id="new-year-sale-title">New Year Sale</h2>
          <p>Welcome the year ahead with sparkling décor, party essentials, and joyful celebrations.</p>
        </div>
      </div>
    </section>
  );
}
