import { Link } from 'react-router-dom';
import { Instagram, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import { useStore } from '../context/StoreContext';

export function Footer() {
  const { settings } = useStore();
  const cleanWa = settings.whatsappBusinessNumber.replace(/[^0-9]/g, '') || '923394817168';

  return (
    <footer className="bg-[#263B32] text-[#F8F5EF] border-t border-[#10251D]">
      <div className="container-atelier section-py pb-[max(2.5rem,calc(2rem+env(safe-area-inset-bottom)))]">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-8 lg:gap-8">
          {/* Brand */}
          <div className="sm:col-span-2 lg:col-span-4 space-y-4 min-w-0">
            <Link to="/" className="font-brand text-xl sm:text-2xl font-bold tracking-[0.02em] text-white inline-block">
              Ash &amp; Treasures
            </Link>
            <p className="text-sm text-[#E8DDCC]/90 leading-relaxed max-w-sm">
              Authentic natural gemstone jewellery and carved stone art. Crafted to bring timeless
              craftsmanship and honest mineral beauty within everyday reach.
            </p>
          </div>

          {/* Shop Categories */}
          <div className="lg:col-span-2 space-y-3 min-w-0">
            <h4 className="font-serif text-base font-medium text-white">Collections</h4>
            <ul className="space-y-1 text-sm text-[#E8DDCC]/85">
              <li>
                <Link to="/shop" className="inline-flex items-center min-h-[36px] py-1 hover:text-white transition-colors">
                  Shop All Pieces
                </Link>
              </li>
              <li>
                <Link to="/jewellery" className="inline-flex items-center min-h-[36px] py-1 hover:text-white transition-colors">
                  Fine Jewellery
                </Link>
              </li>
              <li>
                <Link to="/womens-collection" className="inline-flex items-center min-h-[36px] py-1 hover:text-white transition-colors">
                  Women&apos;s Collection
                </Link>
              </li>
              <li>
                <Link to="/mens-collection" className="inline-flex items-center min-h-[36px] py-1 hover:text-white transition-colors">
                  Men&apos;s Collection
                </Link>
              </li>
              <li>
                <Link to="/stone-art" className="inline-flex items-center min-h-[36px] py-1 hover:text-white transition-colors">
                  Stone Art &amp; Gua Sha
                </Link>
              </li>
            </ul>
          </div>

          {/* Policies */}
          <div className="lg:col-span-3 space-y-3 min-w-0">
            <h4 className="font-serif text-base font-medium text-white">Client Care &amp; Policies</h4>
            <ul className="space-y-1 text-sm text-[#E8DDCC]/85">
              <li>
                <Link to="/account" className="inline-flex items-center min-h-[36px] py-1 hover:text-white transition-colors">
                  My Account &amp; Saved Bag
                </Link>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new CustomEvent('ash:open-ai-chat'))}
                  className="inline-flex items-center min-h-[36px] py-1 text-left hover:text-white transition-colors"
                >
                  Ask AI &amp; WhatsApp Support
                </button>
              </li>
              <li>
                <Link to="/return-policy" className="inline-flex items-center min-h-[36px] py-1 hover:text-white transition-colors">
                  14-Day Return &amp; Exchange Policy
                </Link>
              </li>
              <li>
                <Link to="/shipping-policy" className="inline-flex items-center min-h-[36px] py-1 hover:text-white transition-colors">
                  Shipping &amp; Nationwide Delivery
                </Link>
              </li>
              <li>
                <Link to="/about" className="inline-flex items-center min-h-[36px] py-1 hover:text-white transition-colors">
                  Our Craft &amp; Gemstone Sourcing
                </Link>
              </li>
              <li>
                <Link to="/privacy-policy" className="inline-flex items-center min-h-[36px] py-1 hover:text-white transition-colors">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link to="/terms" className="inline-flex items-center min-h-[36px] py-1 hover:text-white transition-colors">
                  Terms &amp; Conditions
                </Link>
              </li>
            </ul>
          </div>

          {/* Contact & Social */}
          <div className="sm:col-span-2 lg:col-span-3 space-y-3 min-w-0">
            <h4 className="font-serif text-base font-medium text-white">Connect With Us</h4>
            <ul className="space-y-2.5 text-sm text-[#E8DDCC]/90">
              <li>
                <a
                  href={`https://wa.me/${cleanWa}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 py-0.5 hover:text-white transition-colors break-words"
                >
                  <MessageCircle className="w-4 h-4 text-[#B69A65] shrink-0" />
                  <span>WhatsApp: {settings.supportPhoneDisplay}</span>
                </a>
              </li>
              <li className="flex items-center gap-2">
                <Phone className="w-4 h-4 text-[#B69A65] shrink-0" />
                <span>{settings.supportPhoneDisplay}</span>
              </li>
              <li>
                <a
                  href={`mailto:${settings.supportEmail}`}
                  className="inline-flex items-center gap-2 py-0.5 hover:text-white transition-colors break-all"
                >
                  <Mail className="w-4 h-4 text-[#B69A65] shrink-0" />
                  <span>{settings.supportEmail}</span>
                </a>
              </li>
              <li className="flex items-start gap-2">
                <MapPin className="w-4 h-4 text-[#B69A65] shrink-0 mt-0.5" />
                <span>{settings.atelierAddress}</span>
              </li>
            </ul>

            <div className="pt-2 flex flex-wrap items-center gap-3 text-xs text-[#E8DDCC]">
              <a
                href={`https://instagram.com/${settings.instagramHandle.replace('@', '')}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-lg border border-[#B69A65]/40 hover:border-[#B69A65] text-white transition-colors"
              >
                <Instagram className="w-3.5 h-3.5 text-[#B69A65]" />
                Instagram
              </a>
              <a
                href="https://facebook.com"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-lg border border-[#B69A65]/40 hover:border-[#B69A65] text-white transition-colors"
              >
                Facebook
              </a>
            </div>
          </div>
        </div>

        <div className="mt-10 sm:mt-12 pt-6 border-t border-[#E8DDCC]/15 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#E8DDCC]/75 text-center sm:text-left">
          <p>&copy; {new Date().getFullYear()} Ash &amp; Treasures. All rights reserved.</p>
          <div className="flex flex-wrap items-center justify-center gap-5 pr-0 md:pr-14 lg:pr-0">
            <Link to="/contact" className="inline-flex items-center min-h-[40px] py-1 hover:text-white transition-colors">
              Contact Boutique
            </Link>
            <Link to="/admin" className="inline-flex items-center min-h-[40px] py-1 hover:text-white transition-colors">
              Store Owner Portal
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
