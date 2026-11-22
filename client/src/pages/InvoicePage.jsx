import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { orderRequest } from '../api/orders';

const formatRupees = (amount) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(amount);

const formatDate = (date) =>
  new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(date));

export default function InvoicePage() {
  const { orderId } = useParams();
  const [invoice, setInvoice] = useState(null);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;
    orderRequest(`/${encodeURIComponent(orderId)}/invoice`)
      .then((result) => {
        if (active) setInvoice(result.invoice);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [orderId]);

  if (isLoading) {
    return <div className="container page-block"><p>Loading invoice...</p></div>;
  }
  if (error || !invoice) {
    return (
      <div className="container page-block empty-state-card">
        <h1>Invoice unavailable</h1>
        <p role="alert">{error || 'No paid invoice is available for this order.'}</p>
        <Link to="/me" className="primary-btn">Back to account</Link>
      </div>
    );
  }

  const address = invoice.shippingAddress;

  return (
    <div className="container page-block invoice-page">
      <div className="invoice-actions">
        <p>Payment successful. Your tax invoice is ready.</p>
        <button type="button" className="primary-btn" onClick={() => window.print()}>
          Print / Save as PDF
        </button>
      </div>

      <article className="invoice-document">
        <header className="invoice-header">
          <div>
            <p className="eyebrow">Party Vello</p>
            <h1>Tax Invoice</h1>
            <p>Invoice no. <strong>{invoice.invoiceNumber}</strong></p>
            <p>Invoice date: {formatDate(invoice.issueDate)}</p>
          </div>
          <div className="invoice-payment-status">
            <strong>PAID</strong>
            <span>Order {invoice.orderId}</span>
          </div>
        </header>

        <div className="invoice-parties">
          <section>
            <h2>Supplier</h2>
            <strong>{invoice.seller.name}</strong>
            <p>{invoice.seller.address}</p>
            <p>{invoice.seller.state} - {invoice.seller.postalCode}</p>
            <p>GSTIN: {invoice.seller.gstin}</p>
          </section>
          <section>
            <h2>Bill to / Ship to</h2>
            <strong>{invoice.customer.fullName}</strong>
            <p>{address.addressLine1}{address.addressLine2 ? `, ${address.addressLine2}` : ''}</p>
            <p>{address.city}, {address.state} - {address.postalCode}, {address.country}</p>
            <p>Email: {invoice.customer.email} · Phone: {invoice.customer.phone}</p>
            {invoice.customer.gstin && <p>Customer GSTIN: {invoice.customer.gstin}</p>}
          </section>
        </div>

        <p className="invoice-place-of-supply">
          Place of supply: {invoice.placeOfSupply.state} (State code {invoice.placeOfSupply.stateCode})
        </p>

        <div className="invoice-table-wrap">
          <table className="invoice-table">
            <thead>
              <tr>
                <th>Description</th>
                <th>HSN</th>
                <th>Qty / UQC</th>
                <th>Rate</th>
                <th>Taxable value</th>
                <th>GST</th>
                <th>Tax amount</th>
                <th>Line total</th>
              </tr>
            </thead>
            <tbody>
              {invoice.items.map((item) => (
                <tr key={item.productId}>
                  <td>{item.name}<small>SKU: {item.sku}</small></td>
                  <td>{item.hsnCode}</td>
                  <td>{item.quantity} {item.unitOfMeasure}</td>
                  <td>{formatRupees(item.unitPrice)}</td>
                  <td>{formatRupees(item.taxableValue)}</td>
                  <td>{item.gstRate}%</td>
                  <td>
                    {formatRupees(item.taxAmount)}
                    {item.cgstAmount > 0 && <small>CGST {item.cgstRate}% {formatRupees(item.cgstAmount)} · SGST {item.sgstRate}% {formatRupees(item.sgstAmount)}</small>}
                    {item.utgstAmount > 0 && <small>CGST {item.cgstRate}% {formatRupees(item.cgstAmount)} · UTGST {item.utgstRate}% {formatRupees(item.utgstAmount)}</small>}
                    {item.igstAmount > 0 && <small>IGST {item.igstRate}% {formatRupees(item.igstAmount)}</small>}
                  </td>
                  <td>{formatRupees(item.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <dl className="invoice-totals">
          <div><dt>Taxable value</dt><dd>{formatRupees(invoice.subtotal)}</dd></div>
          <div><dt>Total GST</dt><dd>{formatRupees(invoice.taxTotal)}</dd></div>
          {invoice.shippingAmount > 0 && (
            <div>
              <dt>Shipping ({invoice.shippingRatePercent}% of product subtotal; no GST)</dt>
              <dd>{formatRupees(invoice.shippingAmount)}</dd>
            </div>
          )}
          <div className="invoice-grand-total"><dt>Total paid (INR)</dt><dd>{formatRupees(invoice.total)}</dd></div>
        </dl>

        <footer className="invoice-footer">
          <p>Payment provider: {invoice.payment.provider}</p>
          <p>Payment ID: {invoice.payment.paymentId}</p>
          <p>Reverse charge: {invoice.reverseChargeApplicable ? 'Yes' : 'No'}</p>
          <p className="invoice-signature-line">Authorized signatory: ____________________</p>
          <p>Thank you for shopping with Party Vello.</p>
        </footer>
      </article>

      <div className="invoice-actions invoice-bottom-actions">
        <Link to="/products" className="secondary-btn">Continue shopping</Link>
      </div>
    </div>
  );
}
