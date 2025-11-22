require('dotenv').config();
const express = require('express');
const socketIo = require('socket.io');
const { Client, LocalAuth } = require('whatsapp-web.js');
const mongoose = require('mongoose');
const qrcode = require('qrcode');
const http = require('http');
const cors = require('cors');

const app = express();
const server = http.createServer(app);

// Socket.io setup with CORS
const io = socketIo(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

app.use(cors());
app.use(express.json());

// MongoDB connection
const MONGODB_URI = process.env.MONGODB_URI;
if (!MONGODB_URI) {
  console.error('MONGODB_URI is not defined in environment variables');
  process.exit(1);
}

mongoose.connect(MONGODB_URI, {
  useNewUrlParser: true,
  useUnifiedTopology: true,
}).then(() => {
  console.log('Connected to MongoDB');
}).catch(err => {
  console.error('MongoDB connection error:', err);
  process.exit(1);
});

// WhatsApp client
const client = new Client({
  authStrategy: new LocalAuth({
    clientId: "courier-app"
  }),
  puppeteer: {
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  }
});

client.initialize();

// WhatsApp events
client.on('qr', async (qr) => {
  console.log('QR Code received');
  const qrImage = await qrcode.toDataURL(qr);
  io.emit('whatsapp_qr', { qr: qrImage });
});

client.on('ready', () => {
  console.log('WhatsApp client is ready!');
  io.emit('whatsapp_ready');
  io.emit('whatsapp_status', { status: 'connected' });
});

client.on('message', async (msg) => {
  console.log('Message received:', msg.body);
  io.emit('whatsapp_message', {
    from: msg.from,
    message: msg.body,
    timestamp: new Date(),
    customerName: 'Customer'
  });
});

// Socket.io events
io.on('connection', (socket) => {
  console.log('Client connected:', socket.id);
  
  socket.on('courier_online', (data) => {
    console.log('Courier online:', data);
  });
  
  socket.on('send_message', async (data) => {
    try {
      const chatId = data.phoneNumber.includes('@c.us') ? data.phoneNumber : `${data.phoneNumber}@c.us`;
      await client.sendMessage(chatId, data.message);
      socket.emit('message_sent', { success: true, messageId: Date.now() });
    } catch (error) {
      console.error('Send message error:', error);
      socket.emit('message_error', { error: error.message });
    }
  });

  socket.on('disconnect', () => {
    console.log('Client disconnected:', socket.id);
  });
});

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'OK', timestamp: new Date().toISOString() });
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`Backend server running on port ${PORT}`);
});