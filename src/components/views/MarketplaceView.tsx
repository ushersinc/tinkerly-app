import React, { useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  Minus,
  Plus,
  Search,
  ShieldCheck,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { EditorialCover } from '../Artwork';
import { Modal } from '../Modal';
import { buildWhatsAppUrl, formatGhs, makeId } from '../../lib/storage';
import type {
  AppState,
  Campus,
  CartItem,
  MarketplaceProduct,
  University,
  WhatsAppEnquiry,
} from '../../types/tinkerly';

interface MarketplaceViewProps {
  state: AppState;
  university: University;
  campus: Campus;
  cartOpen: boolean;
  onSetCartOpen: (open: boolean) => void;
  selectedProduct: MarketplaceProduct | null;
  onSelectProduct: (product: MarketplaceProduct | null) => void;
  onUpdateProducts: (updater: (prev: MarketplaceProduct[]) => MarketplaceProduct[]) => void;
  onUpdateCart: (updater: (prev: CartItem[]) => CartItem[]) => void;
  onLogEnquiry: (enquiry: WhatsAppEnquiry) => void;
  onReportTarget: (targetType: 'product', targetId: string, label: string) => void;
  onNotify: (text: string, kind?: 'success' | 'info' | 'error') => void;
}

export const MarketplaceView: React.FC<MarketplaceViewProps> = ({
  state,
  university,
  campus,
  cartOpen,
  onSetCartOpen,
  selectedProduct,
  onSelectProduct,
  onUpdateProducts,
  onUpdateCart,
  onLogEnquiry,
  onReportTarget,
  onNotify,
}) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const [listingOpen, setListingOpen] = useState(false);
  const [handoffOpen, setHandoffOpen] = useState(false);
  const [buyerNote, setBuyerNote] = useState('');

  // Add listing fields
  const [pTitle, setPTitle] = useState('');
  const [pPrice, setPPrice] = useState('');
  const [pCategory, setPCategory] = useState('Study Gear');
  const [pCondition, setPCondition] = useState<'New' | 'Lightly Used' | 'Handmade'>('New');
  const [pPickup, setPPickup] = useState('');
  const [pStockNote, setPStockNote] = useState('');
  const [pDesc, setPDesc] = useState('');

  const categories = ['All', ...Array.from(new Set(state.products.map((p) => p.category)))];

  const filtered = state.products.filter((p) => {
    const matchCat = category === 'All' || p.category === category;
    const q = query.trim().toLowerCase();
    const matchQ =
      !q ||
      p.title.toLowerCase().includes(q) ||
      p.description.toLowerCase().includes(q) ||
      p.sellerBusiness.toLowerCase().includes(q);
    return matchCat && matchQ;
  });

  const cartDetails = state.cart
    .map((ci) => {
      const product = state.products.find((p) => p.id === ci.productId);
      return product ? { ...ci, product } : null;
    })
    .filter((x): x is { productId: string; quantity: number; product: MarketplaceProduct } => !!x);

  const subtotal = cartDetails.reduce((sum, item) => sum + item.product.priceGhs * item.quantity, 0);

  const addToCart = (product: MarketplaceProduct) => {
    onUpdateCart((prev) => {
      const existing = prev.find((i) => i.productId === product.id);
      if (existing) {
        return prev.map((i) =>
          i.productId === product.id ? { ...i, quantity: i.quantity + 1 } : i
        );
      }
      return [...prev, { productId: product.id, quantity: 1 }];
    });
    onNotify(`Added ${product.title} to enquiry bag.`, 'success');
  };

  const changeQty = (productId: string, delta: number) => {
    onUpdateCart((prev) =>
      prev
        .map((i) =>
          i.productId === productId ? { ...i, quantity: i.quantity + delta } : i
        )
        .filter((i) => i.quantity > 0)
    );
  };

  const handleCreateListing = (e: React.FormEvent) => {
    e.preventDefault();
    const numericPrice = Number(pPrice);
    if (!pTitle.trim() || !pDesc.trim() || !Number.isFinite(numericPrice) || numericPrice <= 0) {
      onNotify('Enter a valid product title, description, and price.', 'error');
      return;
    }

    const created: MarketplaceProduct = {
      id: makeId('prod'),
      title: pTitle.trim(),
      description: pDesc.trim(),
      priceGhs: numericPrice,
      category: pCategory,
      condition: pCondition,
      sellerId: state.user.id,
      sellerName: state.user.displayName,
      sellerBusiness: state.user.sellerBusinessName || state.user.displayName,
      sellerVerified: state.user.sellerVerificationStatus === 'verified',
      sellerWhatsApp: state.user.sellerWhatsApp || state.user.phone,
      universityId: university.id,
      campusId: campus.id,
      pickupLocation: pPickup.trim() || campus.name,
      stockNote: pStockNote.trim() || 'Confirm availability directly with seller',
      artVariant: 'terracotta',
      createdAt: new Date().toISOString(),
    };
    onUpdateProducts((prev) => [created, ...prev]);
    setPTitle('');
    setPPrice('');
    setPPickup('');
    setPStockNote('');
    setPDesc('');
    setListingOpen(false);
    onNotify('Listing published to your local Marketplace.', 'success');
  };

  const primarySeller = cartDetails[0]?.product;
  const whatsappMessage = [
    `Hello ${primarySeller?.sellerName ?? 'Seller'}, I am enquiring from Tinkerly (${university.shortName}):`,
    ...cartDetails.map(
      (i) => `- ${i.quantity}x ${i.product.title} (${formatGhs(i.product.priceGhs)} each)`
    ),
    `Estimated subtotal: ${formatGhs(subtotal)}`,
    buyerNote.trim() ? `Note: ${buyerNote.trim()}` : '',
    'Please confirm availability and campus pickup time.',
  ]
    .filter(Boolean)
    .join('\n');

  const handleConfirmHandoff = () => {
    if (cartDetails.length === 0) return;
    onLogEnquiry({
      id: makeId('enq'),
      items: cartDetails.map((i) => ({
        productId: i.product.id,
        title: i.product.title,
        quantity: i.quantity,
        unitPriceGhs: i.product.priceGhs,
        sellerName: i.product.sellerName,
      })),
      note: buyerNote.trim(),
      createdAt: new Date().toISOString(),
      status: 'handoff_opened',
    });
    setBuyerNote('');
    setHandoffOpen(false);
    onSetCartOpen(false);
    onNotify('Enquiry logged locally as unverified external WhatsApp contact.', 'info');
  };

  return (
    <div className="space-y-6 animate-tk-fade-up">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#E8D7C1] dark:border-[#2A3B2C] pb-5">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-[#182319] dark:text-[#FAF8F5]">
            Marketplace
          </h1>
          <p className="mt-1 text-sm text-[#5B5248] dark:text-[#C7BEB3]">
            Student-made products and campus resale. Enquiries continue on WhatsApp outside Tinkerly.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setListingOpen(true)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#182319] px-4 text-sm font-medium text-[#182319] dark:text-[#FAF8F5] hover:bg-[#F6EADB] dark:hover:bg-[#233224] transition-colors whitespace-nowrap"
          >
            <Plus className="h-4 w-4 text-[#843216] dark:text-[#D96F4A]" />
            List an item
          </button>
          <button
            type="button"
            onClick={() => onSetCartOpen(true)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#843216] px-4 text-sm font-semibold text-[#FAF8F5] hover:bg-[#6E2810] dark:bg-[#D96F4A] dark:text-[#182319] transition-colors whitespace-nowrap"
          >
            <ShoppingBag className="h-4 w-4" />
            Bag ({state.cart.reduce((s, c) => s + c.quantity, 0)})
          </button>
        </div>
      </div>

      {/* Search & Categories */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#8A7F73]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search products or student shops..."
            className="w-full min-h-[44px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#182319] pl-10 pr-4 text-sm text-[#182319] dark:text-[#FAF8F5]"
          />
        </div>
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar rounded-xl bg-[#F6EADB] dark:bg-[#182319] p-1 border border-[#E8D7C1] dark:border-[#2A3B2C]">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                category === cat
                  ? 'bg-[#FFFFFF] dark:bg-[#263628] text-[#182319] dark:text-[#FAF8F5]'
                  : 'text-[#5B5248] dark:text-[#BDB5AA] hover:text-[#182319] dark:hover:text-[#FAF8F5]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Product Grid */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#182319] p-10 text-center text-sm text-[#5B5248] dark:text-[#C7BEB3]">
          No items match your filter. Try clearing search or list an item yourself.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((product) => (
            <article
              key={product.id}
              className="group flex flex-col overflow-hidden rounded-2xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#182319] hover:-translate-y-0.5 hover:border-[#843216]/50 dark:hover:border-[#D96F4A]/50 transition-all"
            >
              <button
                type="button"
                onClick={() => onSelectProduct(product)}
                className="text-left"
              >
                <EditorialCover variant={product.artVariant} label={product.category} aspect="aspect-[4/3]" />
              </button>
              <div className="flex flex-1 flex-col p-4">
                <div className="flex items-center gap-1.5 text-xs text-[#5B5248] dark:text-[#BDB5AA]">
                  <span>{product.condition}</span>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">{product.sellerBusiness}</span>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectProduct(product)}
                  className="mt-1 text-left font-display text-base font-semibold text-[#182319] dark:text-[#FAF8F5] group-hover:text-[#843216] dark:group-hover:text-[#D96F4A] transition-colors"
                >
                  {product.title}
                </button>
                <p className="mt-1 text-xs text-[#5B5248] dark:text-[#BDB5AA] line-clamp-2">
                  {product.pickupLocation} · {product.sellerVerified ? 'Verified seller' : 'Unverified seller'}
                </p>
                <div className="mt-auto pt-4 flex items-center justify-between gap-2">
                  <span className="font-mono text-base font-medium text-[#182319] dark:text-[#FAF8F5] tabular-nums">
                    {formatGhs(product.priceGhs)}
                  </span>
                  <button
                    type="button"
                    onClick={() => addToCart(product)}
                    className="min-h-[38px] rounded-xl bg-[#F4E4DD] dark:bg-[#3A2218] px-3.5 text-xs font-semibold text-[#843216] dark:text-[#F4C4B2] hover:bg-[#843216] hover:text-[#FAF8F5] dark:hover:bg-[#D96F4A] dark:hover:text-[#182319] transition-colors"
                  >
                    Add to bag
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Product Detail Modal */}
      <Modal
        open={!!selectedProduct}
        onClose={() => onSelectProduct(null)}
        title={selectedProduct?.title ?? ''}
        subtitle={selectedProduct ? `${selectedProduct.category} · ${selectedProduct.condition}` : undefined}
        size="lg"
      >
        {selectedProduct && (
          <div className="space-y-5">
            <EditorialCover variant={selectedProduct.artVariant} label={selectedProduct.sellerBusiness} aspect="aspect-[16/9]" className="rounded-2xl" />
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <div className="font-mono text-2xl font-medium text-[#182319] dark:text-[#FAF8F5] tabular-nums">
                {formatGhs(selectedProduct.priceGhs)}
              </div>
              <div className="inline-flex items-center gap-1.5 text-xs text-[#5B5248] dark:text-[#BDB5AA]">
                {selectedProduct.sellerVerified && (
                  <ShieldCheck className="h-4 w-4 text-[#843216] dark:text-[#D96F4A]" />
                )}
                <span>
                  {selectedProduct.sellerName} ·{' '}
                  {selectedProduct.sellerVerified ? 'Verification completed' : 'Verification pending'}
                </span>
              </div>
            </div>
            <p className="text-sm text-[#352F29] dark:text-[#E2DBD2] leading-relaxed">
              {selectedProduct.description}
            </p>
            <div className="rounded-xl bg-[#F6EADB]/80 dark:bg-[#202E22] p-3.5 text-xs text-[#4C443B] dark:text-[#CEC6BC] space-y-1">
              <p><strong>Pickup area:</strong> {selectedProduct.pickupLocation}</p>
              <p><strong>Availability note:</strong> {selectedProduct.stockNote}</p>
              <p className="pt-1 text-[#5B5248] dark:text-[#BDB5AA]">
                A verification badge confirms identity checks were reviewed—it is not a payment-protection guarantee. Inspect items before paying externally.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <button
                type="button"
                onClick={() => {
                  onReportTarget('product', selectedProduct.id, selectedProduct.title);
                  onSelectProduct(null);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5B5248] hover:text-[#843216] dark:text-[#BDB5AA]"
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                Report listing
              </button>
              <button
                type="button"
                onClick={() => {
                  addToCart(selectedProduct);
                  onSelectProduct(null);
                  onSetCartOpen(true);
                }}
                className="min-h-[44px] rounded-xl bg-[#843216] px-5 text-sm font-semibold text-[#FAF8F5] hover:bg-[#6E2810] dark:bg-[#D96F4A] dark:text-[#182319]"
              >
                Add to enquiry bag
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Cart Slide-out Drawer */}
      <Modal
        open={cartOpen}
        onClose={() => onSetCartOpen(false)}
        title="Enquiry bag"
        subtitle="External WhatsApp handoff at checkout"
        size="drawer"
      >
        {cartDetails.length === 0 ? (
          <div className="py-12 text-center space-y-3">
            <ShoppingBag className="mx-auto h-10 w-10 text-[#C9B8A3] dark:text-[#3A4D3C]" />
            <p className="text-sm text-[#5B5248] dark:text-[#C7BEB3]">
              Your enquiry bag is empty. Add products to prepare a WhatsApp message for the seller.
            </p>
          </div>
        ) : (
          <div className="flex h-full flex-col justify-between gap-6">
            <div className="space-y-3">
              {cartDetails.map((item) => (
                <div
                  key={item.productId}
                  className="rounded-2xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#1E2B20] p-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-[#182319] dark:text-[#FAF8F5] truncate">
                        {item.product.title}
                      </h3>
                      <p className="text-xs text-[#5B5248] dark:text-[#BDB5AA]">
                        {item.product.sellerBusiness} · {formatGhs(item.product.priceGhs)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => changeQty(item.productId, -item.quantity)}
                      aria-label="Remove item"
                      className="text-[#8A7F73] hover:text-[#843216]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="mt-3 flex items-center justify-between">
                    <div className="inline-flex items-center gap-1 rounded-lg border border-[#E8D7C1] dark:border-[#2A3B2C]">
                      <button
                        type="button"
                        onClick={() => changeQty(item.productId, -1)}
                        aria-label="Decrease quantity"
                        className="flex h-8 w-8 items-center justify-center text-[#182319] dark:text-[#FAF8F5]"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-6 text-center font-mono text-xs tabular-nums">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => changeQty(item.productId, 1)}
                        aria-label="Increase quantity"
                        className="flex h-8 w-8 items-center justify-center text-[#182319] dark:text-[#FAF8F5]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <span className="font-mono text-sm font-medium text-[#182319] dark:text-[#FAF8F5] tabular-nums">
                      {formatGhs(item.product.priceGhs * item.quantity)}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <div className="border-t border-[#E8D7C1] dark:border-[#2A3B2C] pt-4 space-y-3">
              <div className="flex items-baseline justify-between text-sm">
                <span className="text-[#5B5248] dark:text-[#C7BEB3]">Estimated subtotal</span>
                <span className="font-mono text-lg font-medium text-[#182319] dark:text-[#FAF8F5] tabular-nums">
                  {formatGhs(subtotal)}
                </span>
              </div>
              <p className="text-xs text-[#5B5248] dark:text-[#BDB5AA] leading-relaxed">
                No payment is taken inside Tinkerly. Continuing opens a prefilled WhatsApp enquiry directly with the seller.
              </p>
              <button
                type="button"
                onClick={() => setHandoffOpen(true)}
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#843216] px-4 text-sm font-semibold text-[#FAF8F5] hover:bg-[#6E2810] dark:bg-[#D96F4A] dark:text-[#182319]"
              >
                Prepare WhatsApp enquiry
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Honest WhatsApp Handoff Modal */}
      <Modal
        open={handoffOpen}
        onClose={() => setHandoffOpen(false)}
        title="You are leaving Tinkerly"
        subtitle="External WhatsApp enquiry handoff"
        size="md"
      >
        <div className="space-y-4">
          <div className="rounded-xl bg-[#F6EADB] dark:bg-[#202E22] p-4 text-xs text-[#4C443B] dark:text-[#CEC6BC] leading-relaxed space-y-1.5">
            <p className="font-semibold text-[#182319] dark:text-[#FAF8F5]">
              Important notice before continuing:
            </p>
            <p>• Tinkerly does not process, secure, or protect external WhatsApp payments.</p>
            <p>• External WhatsApp enquiries are not marked as verified Tinkerly sales or verified income.</p>
            <p>• Confirm availability, inspect the product in a public daytime campus spot, and agree on terms before paying.</p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#182319] dark:text-[#FAF8F5] mb-1">
              Optional note (preferred pickup time or colour)
            </label>
            <input
              type="text"
              value={buyerNote}
              onChange={(e) => setBuyerNote(e.target.value)}
              placeholder="e.g. Available after 3 PM near the library"
              className="w-full min-h-[44px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3.5 text-sm text-[#182319] dark:text-[#FAF8F5]"
            />
          </div>

          <pre className="whitespace-pre-wrap rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] p-3 text-xs font-mono text-[#352F29] dark:text-[#E2DBD2]">
            {whatsappMessage}
          </pre>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <a
              href={buildWhatsAppUrl(primarySeller?.sellerWhatsApp ?? '', whatsappMessage)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleConfirmHandoff}
              className="flex flex-1 min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#843216] px-4 text-sm font-semibold text-[#FAF8F5] hover:bg-[#6E2810] dark:bg-[#D96F4A] dark:text-[#182319]"
            >
              Open WhatsApp & log enquiry
              <ExternalLink className="h-4 w-4" />
            </a>
          </div>
        </div>
      </Modal>

      {/* Add Listing Modal */}
      <Modal
        open={listingOpen}
        onClose={() => setListingOpen(false)}
        title="List an item"
        subtitle="Uses your existing Tinkerly student account"
      >
        <form onSubmit={handleCreateListing} className="space-y-3.5">
          <input
            type="text"
            value={pTitle}
            onChange={(e) => setPTitle(e.target.value)}
            placeholder="Item name"
            className="w-full min-h-[44px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3.5 text-sm text-[#182319] dark:text-[#FAF8F5]"
          />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="number"
              min="1"
              step="0.01"
              value={pPrice}
              onChange={(e) => setPPrice(e.target.value)}
              placeholder="Price (GH₵)"
              className="min-h-[44px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3.5 text-sm text-[#182319] dark:text-[#FAF8F5]"
            />
            <select
              value={pCategory}
              onChange={(e) => setPCategory(e.target.value)}
              className="min-h-[44px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3 text-sm text-[#182319] dark:text-[#FAF8F5]"
            >
              <option>Study Gear</option>
              <option>Books & Notes</option>
              <option>Bags & Carry</option>
              <option>Personal Care</option>
              <option>Clothing</option>
              <option>Electronics</option>
            </select>
            <select
              value={pCondition}
              onChange={(e) => setPCondition(e.target.value as 'New' | 'Lightly Used' | 'Handmade')}
              className="min-h-[44px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3 text-sm text-[#182319] dark:text-[#FAF8F5]"
            >
              <option>New</option>
              <option>Handmade</option>
              <option>Lightly Used</option>
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={pPickup}
              onChange={(e) => setPPickup(e.target.value)}
              placeholder="Campus pickup spot"
              className="min-h-[44px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3.5 text-sm text-[#182319] dark:text-[#FAF8F5]"
            />
            <input
              type="text"
              value={pStockNote}
              onChange={(e) => setPStockNote(e.target.value)}
              placeholder="Availability note"
              className="min-h-[44px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3.5 text-sm text-[#182319] dark:text-[#FAF8F5]"
            />
          </div>
          <textarea
            rows={3}
            value={pDesc}
            onChange={(e) => setPDesc(e.target.value)}
            placeholder="Describe condition, size, or what buyers should check..."
            className="w-full rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3.5 py-2.5 text-sm text-[#182319] dark:text-[#FAF8F5]"
          />
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setListingOpen(false)}
              className="min-h-[42px] rounded-xl px-4 text-sm font-medium text-[#5B5248] dark:text-[#C7BEB3]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[42px] rounded-xl bg-[#843216] px-5 text-sm font-semibold text-[#FAF8F5] dark:bg-[#D96F4A] dark:text-[#182319]"
            >
              Save listing
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
