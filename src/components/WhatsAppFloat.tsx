import { whatsappLink } from '../company';
import { findProduct } from '../data/products';
import { fill, ui } from '../copy';
import { useRoute } from '../router';
import WhatsAppIcon from './WhatsAppIcon';

/** Floating WhatsApp button shown on every page. On a product page the message names the product. */
export default function WhatsAppFloat() {
  const route = useRoute();
  const product = route.page === 'product' ? findProduct(route.slug) : undefined;
  const message = product
    ? fill(ui.whatsapp.product, { product: product.name })
    : ui.whatsapp.hello;

  return (
    <a
      href={whatsappLink(message)}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={ui.whatsapp.float}
      title={ui.whatsapp.float}
      className="fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] end-5 z-40 grid h-14 w-14 place-items-center rounded-full bg-[#25D366] text-[#0b3d1f] shadow-lg shadow-black/15 transition-[background-color,transform] duration-200 hover:bg-[#20bd5a] active:scale-95"
    >
      <WhatsAppIcon className="h-7 w-7" />
    </a>
  );
}
