const express = require('express')
const cors = require('cors')
const nodemailer = require('nodemailer')
const { MongoClient, ServerApiVersion, ObjectId } = require('mongodb')

require('dotenv').config()

const app = express()
const port = process.env.PORT || 5000

app.use(cors())
app.use(express.json())

app.get('/', (req, res) => {
  res.send('Abdus ImpeX API is running!')
})

const uri = process.env.MONGO_DB_URI

const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
})

const database = client.db('abdus-impex-client_db')
const productCollection = database.collection('products')
const quotesCollection = database.collection('quotes')
const galleryCollection = database.collection('gallery')

let dbConnectPromise = null

async function connectDb() {
  if (!uri) {
    throw new Error('MONGO_DB_URI environment variable is missing')
  }
  if (!dbConnectPromise) {
    dbConnectPromise = client
      .connect()
      .then(() => {
        console.log('Connected to MongoDB')
      })
      .catch((err) => {
        dbConnectPromise = null
        throw err
      })
  }
  await dbConnectPromise
}

const mailTransporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.ALERT_EMAIL,
    pass: process.env.EMAIL_APP_PASSWORD,
  },
})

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

const escapeRegex = (val) =>
  String(val || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const normalizeFilterValue = (val) =>
  String(val || '')
    .toLowerCase()
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

const buildSlugRegex = (val) => {
  const clean = normalizeFilterValue(val)
  if (!clean) return null
  const escaped = escapeRegex(clean).replace(/\s+/g, '[-\\s]+')
  return new RegExp(`^${escaped}$`, 'i')
}

// ==================== PRODUCTS API ====================
app.get('/api/products', async (req, res) => {
  try {
    await connectDb()

    const query = {}
    const companyFilter = req.query.company || req.query.companyId

    if (companyFilter) query.companyId = companyFilter

    if (req.query.status) {
      query.status = new RegExp(
        `^${escapeRegex(String(req.query.status).trim())}$`,
        'i',
      )
    }

    if (req.query.category && req.query.category !== 'all') {
      const normalized = String(req.query.category)
        .toLowerCase()
        .replace(/\s*items?$/i, '')
        .trim()

      const candidates = CATEGORY_ALIASES[normalized] || [normalized]
      query.category = {
        $in: candidates.map(
          (item) => new RegExp(`^${escapeRegex(String(item).trim())}$`, 'i'),
        ),
      }
    }

    const filterMap = [
      ['audience', req.query.audience],
      ['gender', req.query.gender],
      ['type', req.query.type],
      ['style', req.query.style],
    ]

    for (const [field, rawValue] of filterMap) {
      const regex = buildSlugRegex(rawValue)
      if (regex) {
        query[field] = regex
      }
    }

    const products = await productCollection
      .find(query)
      .sort({ createdAt: -1 })
      .toArray()

    res.status(200).json(products)
  } catch (error) {
    console.error('Error fetching products from MongoDB:', {
      message: error?.message,
      name: error?.name,
    })
    res.status(500).json({ error: 'Failed to fetch products' })
  }
})

app.get('/api/products/:id', async (req, res) => {
  try {
    await connectDb()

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
    console.error('Error fetching product:', error?.message)
    res.status(500).json({ message: 'Server error' })
  }
})

app.post('/api/products', async (req, res) => {
  try {
    await connectDb()

    const pricePerUnit = Number(req.body.pricePerUnit)
    const minOrderQuantity = Number(req.body.minOrderQuantity)

    const product = {
      ...req.body,
      companyId: req.body.companyId || '64a7e3f8c1b0d9e5f8a1b2c3',
      status: String(req.body.status || 'available').toLowerCase(),
      category: req.body.category
        ? String(req.body.category).toLowerCase().trim()
        : '',
      audience: req.body.audience
        ? normalizeFilterValue(req.body.audience)
        : '',
      gender: req.body.gender ? normalizeFilterValue(req.body.gender) : '',
      type: req.body.type ? normalizeFilterValue(req.body.type) : '',
      style: req.body.style ? normalizeFilterValue(req.body.style) : '',
      pricePerUnit: Number.isFinite(pricePerUnit) ? pricePerUnit : 0,
      minOrderQuantity: Number.isFinite(minOrderQuantity)
        ? minOrderQuantity
        : 0,
      createdAt: new Date(),
    }

    const result = await productCollection.insertOne(product)
    res.status(201).json(result)
  } catch (error) {
    console.error('Error inserting product into MongoDB:', error?.message)
    res.status(500).json({ error: 'Failed to add product' })
  }
})

app.put('/api/products/:id', async (req, res) => {
  try {
    await connectDb()

    const { id } = req.params
    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid product ID' })
    }

    const { _id, ...rawFields } = req.body
    const updateFields = { ...rawFields }

    if (updateFields.status !== undefined) {
      updateFields.status = String(updateFields.status).toLowerCase()
    }
    if (updateFields.category !== undefined) {
      updateFields.category = String(updateFields.category).toLowerCase().trim()
    }
    if (updateFields.audience !== undefined) {
      updateFields.audience = normalizeFilterValue(updateFields.audience)
    }
    if (updateFields.gender !== undefined) {
      updateFields.gender = normalizeFilterValue(updateFields.gender)
    }
    if (updateFields.type !== undefined) {
      updateFields.type = normalizeFilterValue(updateFields.type)
    }
    if (updateFields.style !== undefined) {
      updateFields.style = normalizeFilterValue(updateFields.style)
    }
    if (updateFields.pricePerUnit !== undefined) {
      const n = Number(updateFields.pricePerUnit)
      if (Number.isFinite(n)) updateFields.pricePerUnit = n
    }
    if (updateFields.minOrderQuantity !== undefined) {
      const n = Number(updateFields.minOrderQuantity)
      if (Number.isFinite(n)) updateFields.minOrderQuantity = n
    }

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
    console.error('Error updating product:', error?.message)
    res.status(500).json({ error: 'Failed to update product' })
  }
})

app.delete('/api/products/:id', async (req, res) => {
  try {
    await connectDb()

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
    console.error('Error deleting product:', error?.message)
    res.status(500).json({ error: 'Failed to delete product' })
  }
})

// ==================== QUOTES (RFQ) API ====================
app.post('/api/quotes', async (req, res) => {
  try {
    await connectDb()

    const quoteDoc = {
      ...req.body,
      productId: req.body.productId || null,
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
            <p><strong>Email:</strong> ${quoteDoc.email}</p>
            <p><strong>Phone:</strong> ${quoteDoc.phone}</p>
            <p><strong>Country / Port:</strong> ${quoteDoc.country} ${quoteDoc.destinationPort || ''}</p>
            <hr />
            <p><strong>Product ID:</strong> ${quoteDoc.productId || 'Not specified'}</p>
            <p><strong>Category:</strong> ${quoteDoc.category}</p>
            <p><strong>Product:</strong> ${quoteDoc.productName}</p>
            <p><strong>Quantity:</strong> ${quoteDoc.quantity} ${quoteDoc.unit}</p>
            <p><strong>Incoterms:</strong> ${quoteDoc.incoterms}</p>
            <p><strong>Target Price:</strong> ${quoteDoc.targetPricePerUnit ? `$${quoteDoc.targetPricePerUnit}` : 'Not specified'}</p>
            <p><strong>Packaging:</strong> ${quoteDoc.packagingSpecs || 'Standard'}</p>
            <p><strong>Notes:</strong> ${quoteDoc.notes || 'None'}</p>
          `,
        })
        .catch((err) => console.error('Email alert failed:', err?.message))
    }

    res.status(201).json({
      _id: result.insertedId,
      ...quoteDoc,
    })
  } catch (error) {
    console.error('Error creating quote request:', error?.message)
    res.status(500).json({
      error: 'Failed to submit quote request',
    })
  }
})

app.get('/api/quotes', async (req, res) => {
  try {
    await connectDb()

    const quotes = await quotesCollection
      .find({})
      .sort({ createdAt: -1 })
      .toArray()

    res.status(200).json(quotes)
  } catch (error) {
    console.error('Error fetching quotes:', error?.message)
    res.status(500).json({ error: 'Failed to fetch quotes' })
  }
})

app.patch('/api/quotes/:id', async (req, res) => {
  try {
    await connectDb()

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
    console.error('Error updating quote:', error?.message)
    res.status(500).json({ error: 'Failed to update quote' })
  }
})

// ==================== GALLERY API ====================
app.get('/api/gallery', async (req, res) => {
  try {
    await connectDb()

    const items = await galleryCollection
      .find({})
      .sort({ createdAt: -1 })
      .toArray()
    res.json(items)
  } catch (err) {
    console.error('Error fetching gallery:', err?.message)
    res.status(500).json({ error: 'Failed to load gallery' })
  }
})

app.post('/api/gallery', async (req, res) => {
  try {
    await connectDb()

    const newItem = {
      ...req.body,
      createdAt: new Date(),
    }
    const result = await galleryCollection.insertOne(newItem)
    res.status(201).json({ _id: result.insertedId, ...newItem })
  } catch (err) {
    console.error('Error adding gallery item:', err?.message)
    res.status(500).json({ error: 'Failed to add gallery item' })
  }
})

app.put('/api/gallery/:id', async (req, res) => {
  try {
    await connectDb()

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
    console.error('Error updating gallery item:', err?.message)
    res.status(500).json({ error: 'Failed to update item' })
  }
})

app.delete('/api/gallery/:id', async (req, res) => {
  try {
    await connectDb()

    const { id } = req.params
    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid ID' })
    }
    await galleryCollection.deleteOne({ _id: new ObjectId(id) })
    res.json({ message: 'Deleted' })
  } catch (err) {
    console.error('Error deleting gallery item:', err?.message)
    res.status(500).json({ error: 'Failed to delete item' })
  }
})

if (require.main === module) {
  app.listen(port, () => {
    console.log(`Server listening on port ${port}`)
  })
}

module.exports = app
