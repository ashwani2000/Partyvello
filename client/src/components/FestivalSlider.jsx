import { useEffect, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, Pause, Play, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import christmasBanner from '../assets/christmas-banner.svg';
import newYearBanner from '../assets/new-year-banner.svg';
import makarSankrantiBanner from '../assets/makar-sankranti-banner.svg';
import republicDayBanner from '../assets/republic-day-banner.svg';

const slides = [
  {
    eyebrow: 'A season of warmth, wonder, and giving',
    title: 'Merry Christmas',
    text: 'Make the season brighter with festive décor, thoughtful gifts, and joyful moments.',
    image: christmasBanner,
    alt: 'Illustrated Christmas tree with ornaments, presents, snow, and twinkling lights',
    action: 'Celebrate Christmas',
    href: '/products',
  },
  {
    eyebrow: 'A fresh start filled with bright possibilities',
    title: 'Happy New Year',
    text: 'Welcome the year ahead with sparkling décor, joyful gatherings, and new memories.',
    image: newYearBanner,
    alt: 'New Year celebration illustration with fireworks, confetti, and a midnight clock',
    action: 'Celebrate New Year',
    href: '/products',
  },
  {
    eyebrow: 'A joyful harvest festival under open skies',
    title: 'Happy Makar Sankranti',
    text: 'Celebrate the harvest with colorful kites, cheerful gatherings, and festive decorations.',
    image: makarSankrantiBanner,
    alt: 'Bright Makar Sankranti illustration with colorful kites soaring above the rooftops',
    action: 'Celebrate Sankranti',
    href: '/products',
  },
  {
    eyebrow: 'Honoring our unity, freedom, and shared future',
    title: 'Happy 78th Republic Day',
    text: "Celebrate India's spirit with tricolor décor and moments of pride and togetherness.",
    image: republicDayBanner,
    alt: 'Republic Day illustration with the Indian tricolor, Ashoka Chakra, and India Gate',
    action: 'Celebrate Republic Day',
    href: '/products',
  },
];

export default function FestivalSlider() {
  const [activeSlide, setActiveSlide] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);

  useEffect(() => {
    if (!isPlaying || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const timer = window.setInterval(() => {
      setActiveSlide((current) => (current + 1) % slides.length);
    }, 6500);

    return () => window.clearInterval(timer);
  }, [isPlaying]);

  const moveSlide = (direction) => {
    setActiveSlide((current) => (current + direction + slides.length) % slides.length);
  };

  const slide = slides[activeSlide];

  return (
    <section className="festival-slider" aria-label="Festival celebration banner" aria-roledescription="carousel">
      <article className="festival-slide" role="group" aria-roledescription="slide" aria-label={`${activeSlide + 1} of ${slides.length}`}>
        <img key={slide.image} className="festival-slide-image" src={slide.image} alt={slide.alt} />
        <div className="festival-slide-shade" />
        <div className="festival-slide-content">
          <span className="festival-eyebrow"><Sparkles size={15} /> {slide.eyebrow}</span>
          <h2>{slide.title}</h2>
          <p>{slide.text}</p>
          <Link to={slide.href} className="festival-cta">
            {slide.action} <ArrowRight size={17} />
          </Link>
        </div>
      </article>

      <button type="button" className="festival-arrow previous" onClick={() => moveSlide(-1)} aria-label="Previous slide">
        <ChevronLeft size={22} />
      </button>
      <button type="button" className="festival-arrow next" onClick={() => moveSlide(1)} aria-label="Next slide">
        <ChevronRight size={22} />
      </button>

      <div className="festival-controls" aria-label="Carousel controls">
        <div className="festival-indicators">
          {slides.map((item, index) => (
            <button
              key={item.title}
              type="button"
              className={`festival-indicator ${index === activeSlide ? 'active' : ''}`}
              aria-label={`Show slide ${index + 1}`}
              aria-current={index === activeSlide ? 'true' : undefined}
              onClick={() => setActiveSlide(index)}
            />
          ))}
        </div>
        <button
          type="button"
          className="festival-play-toggle"
          aria-label={isPlaying ? 'Pause carousel' : 'Play carousel'}
          onClick={() => setIsPlaying((playing) => !playing)}
        >
          {isPlaying ? <Pause size={15} /> : <Play size={15} />}
        </button>
      </div>
    </section>
  );
}