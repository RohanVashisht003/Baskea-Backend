require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const Order = require('./models/Order');

const app = express();
app.use(cors());
app.use(express.json());

// Cache MongoDB connection across Vercel serverless invocations
let cachedPromise = null;

async function connectDB() {
  if (mongoose.connection.readyState === 1) return;
  if (!cachedPromise) {
    cachedPromise = mongoose.connect(process.env.MONGO_URI).then((m) => {
      console.log('MongoDB connected for Baskea');
      return m;
    });
  }
  await cachedPromise;
}

// Ensure DB is connected before handling any /api request
app.use('/api', async (req, res, next) => {
  try {
    await connectDB();
    next();
  } catch (err) {
    cachedPromise = null;
    console.error('MongoDB connection error:', err);
    res.status(500).json({ success: false, message: 'Database connection failed' });
  }
});

app.get('/', (req, res) => {
  res.json({ ok: true, service: 'Baskea Backend API' });
});

app.get('/api/health', (req, res) => {
  res.json({ ok: true, dbState: mongoose.connection.readyState });
});

app.post('/api/orders', async (req, res) => {
  try {
    const orderId = req.body.orderId || `BSK-2026-${Math.floor(1000 + Math.random() * 9000)}`;
    const rawPaymentStatus = req.body.paymentStatus || 'PENDING';
    const normalizedPaymentStatus =
      rawPaymentStatus === 'COD_PENDING' ? 'PENDING' : rawPaymentStatus;

    const customerObj = {
      name: req.body.customer?.name || req.body.customerName,
      email: req.body.customer?.email || req.body.email,
      phone: req.body.customer?.phone || req.body.phone,
      address: req.body.customer?.address || req.body.address,
      city: req.body.customer?.city || req.body.city,
      pincode: req.body.customer?.pincode || req.body.pincode,
    };

    const newOrder = await Order.create({
      ...req.body,
      orderId,
      orderNumber: req.body.orderNumber || orderId,
      customer: customerObj,
      customerName: customerObj.name,
      email: customerObj.email,
      phone: customerObj.phone,
      address: customerObj.address,
      city: customerObj.city,
      pincode: customerObj.pincode,
      paymentStatus: normalizedPaymentStatus,
      fulfillmentStatus: req.body.fulfillmentStatus || req.body.orderStatus || 'Confirmed',
      orderStatus: req.body.orderStatus || req.body.fulfillmentStatus || 'Confirmed',
      createdAtMs: req.body.createdAtMs || Date.now(),
    });

    res.status(201).json({ success: true, order: newOrder });
  } catch (err) {
    console.error('Create order error:', err);
    res.status(400).json({ success: false, message: err.message });
  }
});

app.get('/api/orders', async (req, res) => {
  try {
    const orders = await Order.find().sort({ createdAtMs: -1, _id: -1 }).lean();
    const formatted = orders.map((o) => ({
      ...o,
      orderId: o.orderId || o.orderNumber,
      customerName: o.customerName || o.customer?.name || '',
      email: o.email || o.customer?.email || '',
      phone: o.phone || o.customer?.phone || '',
      address: o.address || o.customer?.address || '',
      city: o.city || o.customer?.city || '',
      pincode: o.pincode || o.customer?.pincode || '',
      paymentStatus: o.paymentStatus === 'PENDING' ? 'COD_PENDING' : o.paymentStatus,
      fulfillmentStatus: o.fulfillmentStatus || o.orderStatus || 'Confirmed',
    }));
    res.json({ success: true, orders: formatted });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.patch('/api/orders/:id/status', async (req, res) => {
  try {
    const nextStatus = req.body.fulfillmentStatus || req.body.orderStatus;
    const updated = await Order.findByIdAndUpdate(
      req.params.id,
      {
        fulfillmentStatus: nextStatus,
        orderStatus: nextStatus,
      },
      { new: true }
    );
    if (!updated) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }
    res.json({ success: true, order: updated });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// Only listen on a port locally; Vercel handles the exported app
if (process.env.VERCEL !== '1') {
  const PORT = process.env.PORT || 5000;
  app.listen(PORT, () => console.log(`Baskea API running on http://localhost:${PORT}`));
}

module.exports = app;