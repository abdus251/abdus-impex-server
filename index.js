const express = require('express')
const cors = require('cors')
const nodemailer = require('nodemailer')
const { MongoClient, ServerApiVersion, ObjectId } = require('mongodb')

require('dotenv').config()

const app = express()
const port = 5000

app.use(cors())
app.use(express.json())

app.get('/', (req, res) => {
  res.send('Hello World!')
})

const uri = process.env.MONGO_DB_URI

const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
})

const mailTransporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.ALERT_EMAIL,
    pass: process.env.EMAIL_APP_PASSWORD,
  },
})

// async function run() {
//   try {
//     await client.connect()

client
  .connect(() => {
    console.log('Connected to MongoDB')
  })
  .catch(console.dir)

const database = client.db('abdus-impex-client_db')
const productCollection = database.collection('products')
const quotesCollection = database.collection('quotes')
const galleryCollection = database.collection('gallery')

// new api for admin dashboard
// ==================== DASHBOARD STATS API ====================
// ==================== DASHBOARD STATS API ====================
app.get('/api/dashboard/stats', async (req, res) => {
  try {
    // Ensure MongoDB connection before querying
    await client.connect()

    const [
      totalProducts,
      totalQuotes,
      pendingQuotes,
      completedQuotes,
      totalGalleryItems,
    ] = await Promise.all([
      productCollection.countDocuments({}),
      quotesCollection.countDocuments({}),
      quotesCollection.countDocuments({ status: 'pending' }),
      quotesCollection.countDocuments({ status: 'completed' }),
      galleryCollection.countDocuments({}),
    ])

    const stats = [
      {
        id: 'products',
        title: 'Total Products',
        value: totalProducts,
        description: 'Products listed in your database',
        color: 'blue',
      },
      {
        id: 'quotes',
        title: 'Total Quote Requests',
        value: totalQuotes,
        description: 'All buyer quotation requests',
        color: 'purple',
      },
      {
        id: 'pending',
        title: 'Pending Requests',
        value: pendingQuotes,
        description: 'Requests awaiting action',
        color: 'orange',
      },
      {
        id: 'completed',
        title: 'Completed Requests',
        value: completedQuotes,
        description: 'Successfully completed requests',
        color: 'green',
      },
      {
        id: 'gallery',
        title: 'Gallery Items',
        value: totalGalleryItems,
        description: 'Published photos and videos',
        color: 'red',
      },
    ]

    res.status(200).json(stats)
  } catch (error) {
    console.error('Dashboard stats error:', error)

    res.status(500).json({
      error: 'Failed to load dashboard statistics',
    })
  }
})
// app.get('/api/dashboard/stats', async (req, res) => {
//   try {
//     const [
//       totalProducts,
//       totalQuotes,
//       pendingQuotes,
//       completedQuotes,
//       totalGalleryItems,
//     ] = await Promise.all([
//       productCollection.countDocuments({}),
//       quotesCollection.countDocuments({}),
//       quotesCollection.countDocuments({ status: 'pending' }),
//       quotesCollection.countDocuments({ status: 'completed' }),
//       galleryCollection.countDocuments({}),
//     ])

//     const stats = [
//       {
//         id: 'products',
//         title: 'Total Products',
//         value: totalProducts,
//         description: 'Products listed in your database',
//         color: 'blue',
//       },
//       {
//         id: 'quotes',
//         title: 'Total Quote Requests',
//         value: totalQuotes,
//         description: 'All buyer quotation requests',
//         color: 'purple',
//       },
//       {
//         id: 'pending',
//         title: 'Pending Requests',
//         value: pendingQuotes,
//         description: 'Requests awaiting action',
//         color: 'orange',
//       },
//       {
//         id: 'completed',
//         title: 'Completed Requests',
//         value: completedQuotes,
//         description: 'Successfully completed requests',
//         color: 'green',
//       },
//       {
//         id: 'gallery',
//         title: 'Gallery Items',
//         value: totalGalleryItems,
//         description: 'Published photos and videos',
//         color: 'red',
//       },
//     ]

//     res.status(200).json(stats)
//   } catch (error) {
//     console.error('Dashboard stats error:', error)

//     res.status(500).json({
//       error: 'Failed to load dashboard statistics',
//     })
//   }
// })

const CATEGORY_ALIASES = {
  garments: ['garments', 'garments item', 'textile', 'apparel'],
  jute: ['jute', 'jute item'],
  agriculture: ['agriculture', 'agriculture item', 'grains & pulses'],
  dryfruit: [
    'dryfruit',
    'dry fruits',
    'dry fruits item',
    'spices',
    'spices & foodstuffs',
  ],
}

// ==================== PRODUCTS API ====================
app.get('/api/products', async (req, res) => {
  try {
    const query = {}
    const companyFilter = req.query.company || req.query.companyId

    if (companyFilter) query.companyId = companyFilter
    if (req.query.status) query.status = req.query.status

    if (req.query.category && req.query.category !== 'all') {
      const normalized = String(req.query.category)
        .toLowerCase()
        .replace(/\s*items?$/i, '')
        .trim()

      const candidates = CATEGORY_ALIASES[normalized] || [normalized]
      query.category = {
        $in: candidates.map((item) => new RegExp(`^${item}$`, 'i')),
      }
    }

    const products = await productCollection.find(query).toArray()
    res.status(200).json(products)
  } catch (error) {
    console.error('Error fetching products from MongoDB:', error)
    res.status(500).json({ error: 'Failed to fetch products' })
  }
})

app.get('/api/products/:id', async (req, res) => {
  try {
    const { id } = req.params
    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid product ID' })
    }

    const product = await productCollection.findOne({
      _id: new ObjectId(id),
    })
    if (!product) {
      return res.status(404).json({ message: 'Product not found' })
    }

    res.json(product)
  } catch (error) {
    console.error('Error fetching product:', error)
    res.status(500).json({ message: 'Server error' })
  }
})

app.post('/api/products', async (req, res) => {
  try {
    const product = {
      ...req.body,
      companyId: req.body.companyId || '64a7e3f8c1b0d9e5f8a1b2c3',
      status: req.body.status || 'available',
      pricePerUnit: Number(req.body.pricePerUnit),
      minOrderQuantity: Number(req.body.minOrderQuantity),
      createdAt: new Date(),
    }

    const result = await productCollection.insertOne(product)
    res.status(201).json(result)
  } catch (error) {
    console.error('Error inserting product into MongoDB:', error)
    res.status(500).json({ error: 'Failed to add product' })
  }
})

app.put('/api/products/:id', async (req, res) => {
  try {
    const { id } = req.params
    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid product ID' })
    }

    const { _id, ...updateFields } = req.body
    updateFields.updatedAt = new Date()

    const result = await productCollection.findOneAndUpdate(
      { _id: new ObjectId(id) },
      { $set: updateFields },
      { returnDocument: 'after' },
    )

    if (!result) {
      return res.status(404).json({ error: 'Product not found' })
    }

    res.status(200).json(result)
  } catch (error) {
    console.error('Error updating product:', error)
    res.status(500).json({ error: 'Failed to update product' })
  }
})

app.delete('/api/products/:id', async (req, res) => {
  try {
    const { id } = req.params
    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid product ID' })
    }

    const result = await productCollection.deleteOne({
      _id: new ObjectId(id),
    })

    if (result.deletedCount === 0) {
      return res.status(404).json({ error: 'Product not found' })
    }

    res.status(200).json({ message: 'Product deleted successfully' })
  } catch (error) {
    console.error('Error deleting product:', error)
    res.status(500).json({ error: 'Failed to delete product' })
  }
})

// ==================== QUOTES (RFQ) API ====================
app.post('/api/quotes', async (req, res) => {
  try {
    const quoteDoc = {
      ...req.body,
      status: 'pending',
      isRead: false,
      createdAt: new Date(),
    }

    const result = await quotesCollection.insertOne(quoteDoc)

    if (process.env.ALERT_EMAIL && process.env.EMAIL_APP_PASSWORD) {
      mailTransporter
        .sendMail({
          from: `"Abdus ImpeX RFQ Desk" <${process.env.ALERT_EMAIL}>`,
          to: process.env.ALERT_EMAIL,
          replyTo: quoteDoc.email,
          subject: `New RFQ: ${quoteDoc.productName || quoteDoc.category} (${quoteDoc.quantity} ${quoteDoc.unit})`,
          html: `
                <h2>New Buyer Quotation Request</h2>
                <p><strong>Buyer:</strong> ${quoteDoc.fullName} (${quoteDoc.companyName})</p>
                <p><strong>Email:</strong> ${quoteDoc.email} | <strong>Phone/WhatsApp:</strong> ${quoteDoc.phone}</p>
                <p><strong>Country / Port:</strong> ${quoteDoc.country} ${quoteDoc.destinationPort ? `(${quoteDoc.destinationPort})` : ''}</p>
                <hr />
                <p><strong>Category:</strong> ${quoteDoc.category}</p>
                <p><strong>Product:</strong> ${quoteDoc.productName}</p>
                <p><strong>Quantity:</strong> ${quoteDoc.quantity} ${quoteDoc.unit}</p>
                <p><strong>Incoterms:</strong> ${quoteDoc.incoterms}</p>
                <p><strong>Target Price:</strong> ${quoteDoc.targetPricePerUnit ? `$${quoteDoc.targetPricePerUnit}` : 'Not specified'}</p>
                <p><strong>Packaging:</strong> ${quoteDoc.packagingSpecs || 'Standard'}</p>
                <p><strong>Notes:</strong> ${quoteDoc.notes || 'None'}</p>
              `,
        })
        .catch((err) => console.error('Email alert failed:', err))
    }

    res.status(201).json({ _id: result.insertedId, ...quoteDoc })
  } catch (error) {
    console.error('Error creating quote request:', error)
    res.status(500).json({ error: 'Failed to submit quote request' })
  }
})

app.get('/api/quotes', async (req, res) => {
  try {
    const quotes = await quotesCollection
      .find({})
      .sort({ createdAt: -1 })
      .toArray()

    res.status(200).json(quotes)
  } catch (error) {
    console.error('Error fetching quotes:', error)
    res.status(500).json({ error: 'Failed to fetch quotes' })
  }
})

app.patch('/api/quotes/:id', async (req, res) => {
  try {
    const { id } = req.params
    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid quote ID' })
    }

    const { status, isRead } = req.body
    const updates = { updatedAt: new Date() }
    if (status) updates.status = status
    if (typeof isRead === 'boolean') updates.isRead = isRead

    const updated = await quotesCollection.findOneAndUpdate(
      { _id: new ObjectId(id) },
      { $set: updates },
      { returnDocument: 'after' },
    )

    res.status(200).json(updated)
  } catch (error) {
    console.error('Error updating quote:', error)
    res.status(500).json({ error: 'Failed to update quote' })
  }
})

// ==================== GALLERY API ====================
app.get('/api/gallery', async (req, res) => {
  try {
    const items = await galleryCollection
      .find({})
      .sort({ createdAt: -1 })
      .toArray()
    res.json(items)
  } catch (err) {
    console.error('Error fetching gallery:', err)
    res.status(500).json({ error: 'Failed to load gallery' })
  }
})

app.post('/api/gallery', async (req, res) => {
  try {
    const newItem = {
      ...req.body,
      createdAt: new Date(),
    }
    const result = await galleryCollection.insertOne(newItem)
    res.status(201).json({ _id: result.insertedId, ...newItem })
  } catch (err) {
    console.error('Error adding gallery item:', err)
    res.status(500).json({ error: 'Failed to add gallery item' })
  }
})

// 4. Edit / Update a photo or video
app.put('/api/gallery/:id', async (req, res) => {
  try {
    const { id } = req.params
    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid ID' })
    }

    const { _id, ...updateFields } = req.body
    updateFields.updatedAt = new Date()

    const updated = await galleryCollection.findOneAndUpdate(
      { _id: new ObjectId(id) },
      { $set: updateFields },
      { returnDocument: 'after' },
    )

    if (!updated) {
      return res.status(404).json({ error: 'Gallery item not found' })
    }

    res.status(200).json(updated)
  } catch (err) {
    console.error('Error updating gallery item:', err)
    res.status(500).json({ error: 'Failed to update item' })
  }
})

app.delete('/api/gallery/:id', async (req, res) => {
  try {
    const { id } = req.params
    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid ID' })
    }
    await galleryCollection.deleteOne({ _id: new ObjectId(id) })
    res.json({ message: 'Deleted' })
  } catch (err) {
    console.error('Error deleting gallery item:', err)
    res.status(500).json({ error: 'Failed to delete item' })
  }
})

app.listen(port, () => {
  console.log(`Example app listening on port ${port}`)
})

module.exports = app
