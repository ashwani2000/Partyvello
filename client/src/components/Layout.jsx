import { useEffect, useLayoutEffect, useState } from 'react';
import { Outlet, useLocation, useNavigationType } from 'react-router-dom';
import Header from './Header';
import Footer from './Footer';
import HelpWidgets from './HelpWidgets';
import BottomNav from './BottomNav';

export default function Layout() {
  const location = useLocation();
  const navigationType = useNavigationType();
  const isProductsPage = location.pathname === '/products' || location.pathname.startsWith('/products/');
  const [theme, setTheme] = useState(() =>
    localStorage.getItem('party-vello-theme') === 'dark' ? 'dark' : 'light',
  );

  useLayoutEffect(() => {
    if (navigationType !== 'POP') {
      window.scrollTo({ top: 0, left: 0 });
    }
  }, [location.key, navigationType]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('party-vello-theme', theme);
  }, [theme]);

  return (
    <div className={`app-shell${theme === 'dark' ? ' theme-dark' : ''}${isProductsPage ? ' products-catalog-shell' : ''}`}>
      <Header
        theme={theme}
        onThemeToggle={() => setTheme((currentTheme) => (currentTheme === 'dark' ? 'light' : 'dark'))}
      />
      <main>
        <Outlet />
      </main>
      <Footer />
      <HelpWidgets />
      <BottomNav />
    </div>
  );
}
