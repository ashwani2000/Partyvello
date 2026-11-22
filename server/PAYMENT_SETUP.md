# Razorpay checkout and GST invoices

The checkout uses Razorpay Standard Checkout in INR. The server creates every Razorpay order from catalog prices, stock, and configured SKU tax data; the browser never supplies a payable amount. After checkout, the server verifies the Razorpay signature and confirms the payment is captured before marking the order paid or issuing an invoice.

## Sandbox setup

1. Create a Razorpay account and generate **Test Mode** API credentials.
2. Copy `server/.env.example` to `server/.env`.
3. Keep `RAZORPAY_MODE=test` and configure `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` with test credentials. Keep the secret only in the server environment.
4. Replace the seller address and enter the registered postal code and GSTIN. The GSTIN state code must match `SELLER_STATE`.
5. Confirm with your tax adviser that these sales are not subject to reverse charge, then set `GST_REVERSE_CHARGE_APPLICABLE=no`. Reverse-charge transactions are not supported by this checkout.
6. Set `GST_PRODUCT_TAX_MAP_JSON` to an object keyed by every product SKU. For example:

   ```json
   {"SKU-123":{"hsnCode":"950300","unitOfMeasure":"NOS","gstRate":18}}
   ```

   Use HSN codes, units of measure, and rates confirmed for the actual products by the business's tax adviser. Checkout is intentionally blocked if seller GST details or a cart item's HSN/unit/rate are missing; it does not guess tax rates.
7. Restart the backend. Register or sign in to a retailer account, add an available product, enter a full Indian billing/delivery address, review the server-calculated tax, and complete a Razorpay test payment.

Prices are treated as taxable values **before GST**. Shipping is calculated as 15% of the product subtotal (rounded to paise) and is not included in the GST calculation, as requested. The invoice calculates CGST + SGST (or CGST + UTGST for applicable Union Territories) for a same-state product supply and IGST for an inter-state product supply. Invoice numbers use a `PV/YY-YY/NNNNNN` series, and the invoice is generated only after Razorpay reports a captured payment. Enable automatic payment capture in the Razorpay account settings. Use **Print / Save as PDF** on the invoice page.

## Invoice information captured

The generated invoice contains the invoice number and date, supplier name/address/GSTIN, recipient name and address, recipient GSTIN when supplied, place of supply/state code, product description and SKU, HSN, quantity/UQC, unit rate, taxable value, GST rate and tax split, reverse-charge status, total paid, and Razorpay payment reference. The print layout includes an authorized-signatory line.

The supplied seller information (`PartyVello`, Behrampur, Ghaziabad) is not sufficient by itself to issue a tax invoice. Complete the legal registered address, postal code, GSTIN, reverse-charge confirmation, and per-SKU HSN/UQC/rates before accepting payments. Confirm invoice wording, e-invoicing applicability, and all tax classifications with a qualified Indian tax professional before switching to live payments.

## Production

Do not use test credentials for live payments. After completing Razorpay account verification and tax setup, set `RAZORPAY_MODE=live`, set the **Live Mode** API credentials in the production server's secret environment, set `NODE_ENV=production`, and verify successful captured payments and invoices in production before launch. The backend rejects a key whose test/live prefix does not match `RAZORPAY_MODE`. Never put `RAZORPAY_KEY_SECRET` or database/JWT secrets in frontend variables or source control.
