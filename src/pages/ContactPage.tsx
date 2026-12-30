import { useState, type FormEvent } from 'react';
import { Check, CheckCircle2, Copy, ExternalLink, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { SeoHead } from '../components/SeoHead';
import { safeFetchJson } from '../utils/api';

function normalizeWaDigits(raw: string): string {
  const digits = raw.replace(/[^0-9]/g, '');
  if (!digits) return '923394817168';
  if (digits.startsWith('0')) return `92${digits.slice(1)}`;
  return digits;
}

function buildInquiryMessage(payload: {
  name: string;
  phone: string;
  email?: string;
  subject: string;
  message: string;
}): string {
  return [
    'ASH & TREASURES – NEW CONTACT INQUIRY',
    '',
    `Name: ${payload.name.trim()}`,
    `Phone / WhatsApp: ${payload.phone.trim()}`,
    payload.email?.trim() ? `Email: ${payload.email.trim()}` : null,
    `Topic: ${payload.subject.trim() || 'General Boutique Inquiry'}`,
    '',
    'Message:',
    payload.message.trim(),
  ]
    .filter((line): line is string => line !== null)
    .join('\n');
}

export function ContactPage() {
  const { settings } = useStore();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('Gemstone Inquiry');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submittedWaUrl, setSubmittedWaUrl] = useState('');
  const [submittedMessageText, setSubmittedMessageText] = useState('');
  const [waAutoStatus, setWaAutoStatus] = useState<'sent' | 'failed' | 'unconfigured'>('unconfigured');
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  const waDigits = normalizeWaDigits(settings.whatsappBusinessNumber);
  const waLink = `https://wa.me/${waDigits}`;
  const displayPhone = settings.supportPhoneDisplay || '+92 339 4817168';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanPhone = phone.trim();
    const cleanEmail = email.trim();
    const cleanSubject = subject.trim() || 'Gemstone Inquiry';
    const cleanMessage = message.trim();

    if (!cleanName || !cleanPhone || !cleanMessage) {
      setError('Please complete your name, phone number, and message.');
      return;
    }

    setSending(true);
    setError('');
    setCopied(false);

    const formattedText = buildInquiryMessage({
      name: cleanName,
      phone: cleanPhone,
      email: cleanEmail,
      subject: cleanSubject,
      message: cleanMessage,
    });
    const fallbackWaUrl = `https://wa.me/${waDigits}?text=${encodeURIComponent(formattedText)}`;

    try {
      const res = await safeFetchJson<{
        error?: string;
        whatsappUrl?: string;
        whatsappStatus?: 'sent' | 'failed' | 'unconfigured';
      }>('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: cleanName,
          phone: cleanPhone,
          email: cleanEmail,
          subject: cleanSubject,
          message: cleanMessage,
        }),
      });

      if (res.isStaticFallback) {
        try {
          const key = 'ash_treasures_contact_v1';
          const prev = JSON.parse(localStorage.getItem(key) || '[]');
          const list = Array.isArray(prev) ? prev : [];
          list.unshift({
            id: `inq-${Date.now()}`,
            name: cleanName,
            phone: cleanPhone,
            email: cleanEmail,
            subject: cleanSubject,
            message: cleanMessage,
            createdAt: new Date().toISOString(),
          });
          localStorage.setItem(key, JSON.stringify(list.slice(0, 20)));
        } catch {
          // ignore
        }
        setSubmittedMessageText(formattedText);
        setSubmittedWaUrl(fallbackWaUrl);
        setWaAutoStatus('unconfigured');
        setSubmitted(true);
        setName('');
        setPhone('');
        setEmail('');
        setMessage('');
        return;
      }

      if (!res.ok) {
        setError(res.error || 'Could not send message.');
        setSending(false);
        return;
      }

      setSubmittedMessageText(formattedText);
      setSubmittedWaUrl(res.data?.whatsappUrl || fallbackWaUrl);
      setWaAutoStatus(res.data?.whatsappStatus || 'unconfigured');
      setSubmitted(true);
      setName('');
      setPhone('');
      setEmail('');
      setMessage('');
    } catch {
      setError('Network error sending message.');
    } finally {
      setSending(false);
    }
  };

  const handleCopyMessage = async () => {
    if (!submittedMessageText) return;
    try {
      await navigator.clipboard.writeText(submittedMessageText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // ignore clipboard refusal
    }
  };

  return (
    <div className="section-py-compact">
      <SeoHead
        title="Contact Us — Ash & Treasures"
        description="Reach the Ash & Treasures concierge team via WhatsApp, email, or our boutique inquiry form."
      />

      <div className="container-atelier">
        <div className="max-w-2xl mb-8 sm:mb-10">
          <p className="text-xs font-semibold tracking-[0.1em] uppercase text-[#725B2C] mb-1.5">
            Boutique Concierge
          </p>
          <h1 className="fluid-page-title font-medium text-[#263B32] mb-3">Contact Us</h1>
          <p className="text-sm sm:text-base text-[#57534E]">
            Need sizing advice, gemstone authenticity details, or order assistance? Our team is
            happy to guide you.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-start">
          <div className="lg:col-span-5 bg-[#263B32] text-[#F8F5EF] rounded-2xl p-5 sm:p-8 space-y-6">
            <h2 className="font-serif text-2xl font-medium text-white">Direct Channels</h2>
            <div className="space-y-4 text-sm">
              <a
                href={waLink}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-start gap-3 p-3.5 rounded-xl bg-[#10251D]/60 border border-[#B69A65]/40 hover:border-[#B69A65] transition-colors"
              >
                <MessageCircle className="w-5 h-5 text-[#B69A65] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="font-semibold text-white">WhatsApp Business Concierge</div>
                  <div className="text-xs text-[#E8DDCC] mt-0.5 tabular-nums">{displayPhone}</div>
                </div>
              </a>

              <div className="flex items-start gap-3">
                <Phone className="w-5 h-5 text-[#B69A65] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="font-semibold text-white">Phone Support</div>
                  <div className="text-xs text-[#E8DDCC] mt-0.5 tabular-nums">
                    {displayPhone} · Mon–Sat, 10am – 8pm PKT
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <Mail className="w-5 h-5 text-[#B69A65] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="font-semibold text-white">Email</div>
                  <div className="text-xs text-[#E8DDCC] mt-0.5 break-all">{settings.supportEmail}</div>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <MapPin className="w-5 h-5 text-[#B69A65] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="font-semibold text-white">Atelier Studio</div>
                  <div className="text-xs text-[#E8DDCC] mt-0.5">{settings.atelierAddress}</div>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 bg-white border border-[#E8DDCC] rounded-2xl p-5 sm:p-8">
            {submitted ? (
              <div className="py-6 sm:py-8 text-center space-y-4">
                <CheckCircle2 className="w-10 h-10 text-[#263B32] mx-auto" />
                <h2 className="font-serif text-2xl text-[#263B32]">
                  {waAutoStatus === 'sent'
                    ? 'Sent to WhatsApp'
                    : 'Ready to Send on WhatsApp'}
                </h2>
                <p className="text-sm text-[#57534E] max-w-md mx-auto leading-relaxed">
                  {waAutoStatus === 'sent'
                    ? `Your inquiry has been saved and delivered to our WhatsApp concierge (${displayPhone}). You can also open the chat directly below.`
                    : `Your inquiry has been saved. Tap below to open WhatsApp (${displayPhone}) with your message pre-filled and press Send.`}
                </p>

                {submittedMessageText && (
                  <pre className="text-left text-xs text-[#252525] whitespace-pre-wrap break-words font-sans bg-[#FCF9F3] border border-[#E8DDCC] rounded-xl p-4 max-w-lg mx-auto">
                    {submittedMessageText}
                  </pre>
                )}

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-1">
                  <a
                    href={submittedWaUrl || waLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[46px] px-6 py-2.5 rounded-lg bg-[#263B32] text-white text-sm font-semibold hover:bg-[#10251D] transition-colors inline-flex items-center justify-center gap-2"
                  >
                    <MessageCircle className="w-4 h-4 text-[#B69A65]" />
                    <span>Open WhatsApp &amp; Send</span>
                    <ExternalLink className="w-3.5 h-3.5 opacity-80" />
                  </a>
                  <button
                    type="button"
                    onClick={handleCopyMessage}
                    className="min-h-[46px] px-4 py-2.5 rounded-lg border border-[#E8DDCC] text-xs font-semibold text-[#263B32] hover:border-[#B69A65] transition-colors inline-flex items-center justify-center gap-1.5"
                  >
                    {copied ? <Check className="w-4 h-4 text-emerald-700" /> : <Copy className="w-4 h-4" />}
                    {copied ? 'Copied' : 'Copy Message'}
                  </button>
                </div>

                <div>
                  <button
                    type="button"
                    onClick={() => setSubmitted(false)}
                    className="mt-1 min-h-[40px] px-4 py-2 text-xs font-semibold text-[#725B2C] hover:text-[#263B32] underline underline-offset-4"
                  >
                    Send Another Message
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <h2 className="font-serif text-2xl font-medium text-[#263B32] mb-2">
                  Send a Note
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="contact-name"
                      className="block text-xs font-semibold text-[#263B32] mb-1.5"
                    >
                      Your Name *
                    </label>
                    <input
                      id="contact-name"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full h-12 px-3.5 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-base sm:text-sm focus:outline-none focus:border-[#B69A65]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="contact-phone"
                      className="block text-xs font-semibold text-[#263B32] mb-1.5"
                    >
                      Phone / WhatsApp *
                    </label>
                    <input
                      id="contact-phone"
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full h-12 px-3.5 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-base sm:text-sm focus:outline-none focus:border-[#B69A65]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="contact-email"
                      className="block text-xs font-semibold text-[#263B32] mb-1.5"
                    >
                      Email Address
                    </label>
                    <input
                      id="contact-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full h-12 px-3.5 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-base sm:text-sm focus:outline-none focus:border-[#B69A65]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="contact-topic"
                      className="block text-xs font-semibold text-[#263B32] mb-1.5"
                    >
                      Topic
                    </label>
                    <select
                      id="contact-topic"
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      className="w-full h-12 px-3.5 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-base sm:text-sm focus:outline-none focus:border-[#B69A65]"
                    >
                      <option>Gemstone Inquiry</option>
                      <option>Custom Sizing</option>
                      <option>Order Status</option>
                      <option>Gifting &amp; Bulk Orders</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="contact-message"
                    className="block text-xs font-semibold text-[#263B32] mb-1.5"
                  >
                    Message *
                  </label>
                  <textarea
                    id="contact-message"
                    rows={4}
                    required
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    className="w-full p-3.5 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-base sm:text-sm focus:outline-none focus:border-[#B69A65]"
                  />
                </div>

                {error && <p className="text-xs text-[#ba1a1a]">{error}</p>}

                <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-1">
                  <button
                    type="submit"
                    disabled={sending}
                    className="w-full sm:w-auto px-6 h-12 rounded-lg bg-[#263B32] text-white text-sm font-semibold hover:bg-[#10251D] transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    <MessageCircle className="w-4 h-4 text-[#B69A65]" />
                    {sending ? 'Preparing...' : 'Send to WhatsApp'}
                  </button>
                  <p className="text-xs text-[#57534E] tabular-nums">
                    Forwards your inquiry to WhatsApp {displayPhone}.
                  </p>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

