import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { orderRequest } from '../api/orders';
import { indiaStates } from '../data/indiaStates';
import { calculateShippingAmount, SHIPPING_RATE_PERCENT } from '../utils/pricing';

const loadRazorpay = () => {
  if (window.Razorpay) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Unable to load Razorpay Checkout. Check your internet connection and try again.'));
    document.body.appendChild(script);
  });
};

const formatRupees = (amount) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(amount);

export default function CheckoutPage() {
  const { cart, subtotal, clearCart, user } = useApp();
  const estimatedShipping = calculateShippingAmount(subtotal);
  const navigate = useNavigate();
  const [form, setForm] = useState({
    customer: {
      fullName: user?.name || user?.fullName || '',
      email: user?.email || '',
      phone: user?.phone || '',
      gstin: user?.gstin || '',
    },
    shippingAddress: {
      addressLine1: user?.businessAddress || '',
      addressLine2: '',
      city: user?.city || '',
      state: user?.state || '',
      postalCode: user?.postalCode || '',
    },
  });
  const [quote, setQuote] = useState(null);
  const [error, setError] = useState('');
  const [isQuoting, setIsQuoting] = useState(false);
  const [isPaying, setIsPaying] = useState(false);

  const updateForm = (section, field, value) => {
    setForm((current) => ({
      ...current,
      [section]: { ...current[section], [field]: value },
    }));
    setQuote(null);
    setError('');
  };

  const getRequestPayload = () => ({
    items: cart.map((item) => ({ productId: item.id, quantity: item.quantity })),
    customer: form.customer,
    shippingAddress: form.shippingAddress,
  });

  const handleQuote = async (event) => {
    event.preventDefault();
    setError('');
    setIsQuoting(true);
    try {
      const result = await orderRequest('/quote', getRequestPayload());
      setQuote(result.quote);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsQuoting(false);
    }
  };

  const handleVerifyPayment = async (checkoutResponse, orderId) => {
    try {
      await orderRequest('/payment/verify', {
        orderId,
        ...checkoutResponse,
      });
      clearCart();
      navigate(`/orders/${encodeURIComponent(orderId)}/invoice`);
    } catch (requestError) {
      const paymentId = checkoutResponse.razorpay_payment_id || 'not returned';
      setError(`Payment ${paymentId} may have completed, but verification could not finish: ${requestError.message} Please contact support before trying again.`);
      setIsPaying(false);
    }
  };

  const handlePayment = async () => {
    setError('');
    setIsPaying(true);
    try {
      const result = await orderRequest('/payment/order', getRequestPayload());
      if (Number(result.quote.total) !== Number(quote.total)) {
        setQuote(result.quote);
        setError('The order total changed. Review the updated total and select Pay now again.');
        setIsPaying(false);
        return;
      }

      await loadRazorpay();
      const checkout = new window.Razorpay({
        key: result.keyId,
        amount: result.amount,
        currency: result.currency,
        name: result.quote.seller.name,
        description: `Order for ${result.quote.items.length} product${result.quote.items.length === 1 ? '' : 's'}`,
        order_id: result.razorpayOrderId,
        prefill: {
          name: result.customer.fullName,
          email: result.customer.email,
          contact: result.customer.phone,
        },
        theme: { color: '#7c3aed' },
        handler: (response) => handleVerifyPayment(response, result.orderId),
        modal: {
          ondismiss: () => setIsPaying(false),
        },
      });
      checkout.on('payment.failed', (response) => {
        setError(response.error?.description || 'Payment failed. Your cart has not been cleared; please try again.');
        setIsPaying(false);
      });
      checkout.open();
    } catch (requestError) {
      setError(requestError.message);
      setIsPaying(false);
    }
  };

  if (!user) {
    return (
      <div className="container page-block empty-state-card">
        <h1>Sign in to checkout</h1>
        <p>Sign in or create an account to place an order and receive its invoice.</p>
        <div className="invoice-actions">
          <Link to="/login" state={{ from: '/checkout' }} className="primary-btn">Login</Link>
          <Link to="/register" state={{ from: '/checkout' }} className="secondary-btn">Create account</Link>
        </div>
      </div>
    );
  }

  if (cart.length === 0) {
    return (
      <div className="container page-block empty-state-card">
        <h1>Your cart is empty</h1>
        <Link to="/products" className="primary-btn">Explore products</Link>
      </div>
    );
  }

  return (
    <div className="container page-block checkout-page">
      <div className="section-heading">
        <h1>Checkout</h1>
        <p>Payments are processed securely by Razorpay. Prices shown below exclude GST.</p>
      </div>

      <div className="checkout-layout">
        <form className="form-card checkout-form" onSubmit={handleQuote}>
          <h3>Billing and delivery details</h3>
          <div className="form-grid two-col">
            <label>
              Full name
              <input
                autoComplete="name"
                value={form.customer.fullName}
                onChange={(event) => updateForm('customer', 'fullName', event.target.value)}
                maxLength={120}
                required
              />
            </label>
            <label>
              Email
              <input
                type="email"
                autoComplete="email"
                value={form.customer.email}
                onChange={(event) => updateForm('customer', 'email', event.target.value)}
                required
              />
            </label>
            <label>
              Mobile number
              <input
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                value={form.customer.phone}
                onChange={(event) => updateForm('customer', 'phone', event.target.value.replace(/\D/g, '').slice(-10))}
                pattern="[0-9]{10}"
                maxLength={10}
                required
              />
            </label>
            <label>
              GSTIN (optional)
              <input
                autoComplete="off"
                value={form.customer.gstin}
                onChange={(event) => updateForm('customer', 'gstin', event.target.value.toUpperCase())}
                maxLength={15}
                placeholder="For business invoices"
              />
            </label>
          </div>

          <label>
            Address
            <input
              autoComplete="address-line1"
              value={form.shippingAddress.addressLine1}
              onChange={(event) => updateForm('shippingAddress', 'addressLine1', event.target.value)}
              required
            />
          </label>
          <label>
            Apartment, suite, etc. (optional)
            <input
              autoComplete="address-line2"
              value={form.shippingAddress.addressLine2}
              onChange={(event) => updateForm('shippingAddress', 'addressLine2', event.target.value)}
            />
          </label>
          <div className="form-grid three-col">
            <label>
              City
              <input
                autoComplete="address-level2"
                value={form.shippingAddress.city}
                onChange={(event) => updateForm('shippingAddress', 'city', event.target.value)}
                required
              />
            </label>
            <label>
              State / UT
              <select
                autoComplete="address-level1"
                value={form.shippingAddress.state}
                onChange={(event) => updateForm('shippingAddress', 'state', event.target.value)}
                required
              >
                <option value="">Select state</option>
                {indiaStates.map((state) => <option key={state} value={state}>{state}</option>)}
              </select>
            </label>
            <label>
              PIN code
              <input
                inputMode="numeric"
                autoComplete="postal-code"
                value={form.shippingAddress.postalCode}
                onChange={(event) => updateForm('shippingAddress', 'postalCode', event.target.value.replace(/\D/g, '').slice(0, 6))}
                pattern="[1-9][0-9]{5}"
                maxLength={6}
                required
              />
            </label>
          </div>

          {error && <p className="auth-error" role="alert">{error}</p>}
          <button type="submit" className="primary-btn full-width" disabled={isQuoting || isPaying}>
            {isQuoting ? 'Calculating GST...' : 'Review order'}
          </button>
        </form>

        <aside className="summary-card checkout-summary">
          <h3>Order summary</h3>
          {quote ? (
            <>
              {quote.items.map((item) => (
                <div key={item.productId} className="invoice-summary-item">
                  <span>{item.name} × {item.quantity}</span>
                  <strong>{formatRupees(item.total)}</strong>
                  <small>HSN {item.hsnCode} · GST {item.gstRate}%</small>
                </div>
              ))}
              <div className="summary-row"><span>Taxable value</span><strong>{formatRupees(quote.subtotal)}</strong></div>
              <div className="summary-row"><span>GST</span><strong>{formatRupees(quote.taxTotal)}</strong></div>
              <div className="summary-row"><span>Shipping ({quote.shippingRatePercent}%; no GST)</span><strong>{formatRupees(quote.shippingAmount)}</strong></div>
              <div className="summary-row"><span>Reverse charge</span><strong>{quote.reverseChargeApplicable ? 'Yes' : 'No'}</strong></div>
              <div className="summary-row total"><span>Total payable</span><strong>{formatRupees(quote.total)}</strong></div>
              <button type="button" className="primary-btn full-width" onClick={handlePayment} disabled={isPaying}>
                {isPaying ? 'Opening secure payment...' : `Pay ${formatRupees(quote.total)}`}
              </button>
            </>
          ) : (
            <>
              {cart.map((item) => (
                <div key={item.id} className="summary-row">
                  <span>{item.name} × {item.quantity}</span>
                  <strong>{formatRupees(item.price * item.quantity)}</strong>
                </div>
              ))}
              <div className="summary-row"><span>Taxable value (estimate)</span><strong>{formatRupees(subtotal)}</strong></div>
              <div className="summary-row"><span>Shipping estimate ({SHIPPING_RATE_PERCENT}%)</span><strong>{formatRupees(estimatedShipping)}</strong></div>
              <div className="summary-row total"><span>Estimated total (before GST)</span><strong>{formatRupees(subtotal + estimatedShipping)}</strong></div>
              <p className="invoice-note">GST is calculated on products only. Shipping is 15% of the product subtotal and is not taxed.</p>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
