import { lazy, Suspense, useEffect } from 'react';
import BoqBand from './components/BoqBand';
import Footer from './components/Footer';
import Navbar from './components/Navbar';
import WhatsAppFloat from './components/WhatsAppFloat';
import Home from './pages/Home';
import Materials from './pages/Materials';
import NotFound from './pages/NotFound';
import Product from './pages/Product';
import { RouterProvider, useRoute } from './router';
import { applyHead, getHead } from './seo';

// The staff area is its own chunk: visitors to the public site never download it.
const Staff = lazy(() => import('./staff/Staff'));

// Privacy-friendly visit counter: no cookies, no IP stored (see api/hit.ts). Skipped for staff pages and Do Not Track.
let entryReferrer: string | null = null;
function countVisit(path: string) {
  if (typeof navigator === 'undefined' || navigator.doNotTrack === '1') return;
  entryReferrer ??= document.referrer;
  const body = JSON.stringify({ path, ref: entryReferrer });
  navigator.sendBeacon?.('/api/hit', new Blob([body], { type: 'application/json' }));
}

function Page() {
  const route = useRoute();

  // Keep the head tags in step with the page after in-app navigation.
  useEffect(() => {
    const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    applyHead(getHead(route, canonical ? new URL(canonical.href).origin : window.location.origin));
  }, [route]);

  useEffect(() => {
    if (route.page !== 'staff') countVisit(route.path);
  }, [route.path, route.page]);

  if (route.page === 'staff')
    return (
      <Suspense fallback={null}>
        <Staff />
      </Suspense>
    );

  return (
    <div className="min-h-screen bg-white overflow-x-hidden">
      <Navbar />
      <main>
        {route.page === 'home' && <Home />}
        {route.page === 'materials' && <Materials />}
        {route.page === 'product' && <Product key={route.slug} slug={route.slug} />}
        {route.page === 'notfound' && <NotFound />}
      </main>
      <BoqBand />
      <Footer />
      <WhatsAppFloat />
    </div>
  );
}

export default function App({ path }: { path: string }) {
  return (
    <RouterProvider initialPath={path}>
      <Page />
    </RouterProvider>
  );
}
