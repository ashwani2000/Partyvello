import mongoose from 'mongoose';
import Product from '../models/Product.js';
import { demoProducts } from '../data/mockData.js';
import { budgetProducts } from '../data/budgetProducts.js';

const previousBalloonImages = {
  'BPP-101': 'https://images.unsplash.com/photo-1530103862676-de8c9debad1d?auto=format&fit=crop&w=900&q=80',
  'BPP-208': 'https://images.unsplash.com/photo-1507504031003-b417219a0fde?auto=format&fit=crop&w=900&q=80',
  'BPP-216': 'https://images.unsplash.com/photo-1527529482837-4698179dc6ce?auto=format&fit=crop&w=900&q=80',
  'BPP-224': 'https://images.unsplash.com/photo-1492684223066-81342ee5ff30?auto=format&fit=crop&w=900&q=80',
  'BUD-501': 'https://images.unsplash.com/photo-1507504031003-b417219a0fde?auto=format&fit=crop&w=900&q=80',
  'BUD-502': 'https://images.unsplash.com/photo-1507504031003-b417219a0fde?auto=format&fit=crop&w=900&q=80',
  'BUD-503': 'https://images.unsplash.com/photo-1507504031003-b417219a0fde?auto=format&fit=crop&w=900&q=80',
  'BUD-504': 'https://images.unsplash.com/photo-1507504031003-b417219a0fde?auto=format&fit=crop&w=900&q=80',
  'BUD-505': 'https://images.unsplash.com/photo-1507504031003-b417219a0fde?auto=format&fit=crop&w=900&q=80',
  'BUD-506': 'https://images.unsplash.com/photo-1507504031003-b417219a0fde?auto=format&fit=crop&w=900&q=80',
  'BUD-507': 'https://images.unsplash.com/photo-1507504031003-b417219a0fde?auto=format&fit=crop&w=900&q=80',
  'BUD-508': 'https://images.unsplash.com/photo-1507504031003-b417219a0fde?auto=format&fit=crop&w=900&q=80',
  'BUD-509': 'https://images.unsplash.com/photo-1507504031003-b417219a0fde?auto=format&fit=crop&w=900&q=80',
  'BUD-510': 'https://images.unsplash.com/photo-1507504031003-b417219a0fde?auto=format&fit=crop&w=900&q=80',
};

export const ensureDemoProducts = async () => {
  if (mongoose.connection.readyState !== 1) return;

  const seededProducts = [...demoProducts, ...budgetProducts];
  const operations = [
    ...seededProducts
      .filter((product) => previousBalloonImages[product.sku])
      .map((product) => ({
        updateOne: {
          filter: { sku: product.sku, image: previousBalloonImages[product.sku] },
          update: { $set: { image: product.image } },
        },
      })),
    ...seededProducts.map(({ id, image, ...product }) => ({
      updateOne: {
        filter: { sku: product.sku },
        update: {
          $setOnInsert: { ...product, image },
        },
        upsert: true,
      },
    })),
  ];

  await Product.bulkWrite(operations);
};
