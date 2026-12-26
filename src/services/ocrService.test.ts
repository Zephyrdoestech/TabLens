import { describe, expect, it } from 'vitest';
import {
  categorizeItemName,
  parseReceiptLines,
  validateReceiptImageFile,
  validateVisionPayload,
} from './ocrService';

describe('validateReceiptImageFile', () => {
  it('accepts JPG, PNG, WebP, HEIC/HEIF, and empty-MIME camera captures within 25MB', () => {
    expect(validateReceiptImageFile({ type: 'image/jpeg', size: 1024 })).toEqual({
      ok: true,
    });
    expect(validateReceiptImageFile({ type: 'image/png', size: 5000 })).toEqual({
      ok: true,
    });
    expect(validateReceiptImageFile({ type: 'image/webp', size: 5000 })).toEqual({
      ok: true,
    });
    expect(validateReceiptImageFile({ type: 'image/heic', size: 5000 })).toEqual({
      ok: true,
    });
    expect(validateReceiptImageFile({ type: 'image/heif', size: 5000 })).toEqual({
      ok: true,
    });
    expect(
      validateReceiptImageFile({ type: '', size: 20 * 1024 * 1024, name: 'IMG_001.jpg' })
    ).toEqual({ ok: true });

    expect(validateReceiptImageFile({ type: 'application/pdf', size: 5000 }).ok).toBe(
      false
    );
    expect(validateReceiptImageFile({ type: '', size: 5000, name: 'notes.txt' }).ok).toBe(
      false
    );
    expect(validateReceiptImageFile({ type: 'image/png', size: 0 }).ok).toBe(false);
    expect(
      validateReceiptImageFile({ type: 'image/png', size: 26 * 1024 * 1024 }).ok
    ).toBe(false);
  });
});

describe('categorizeItemName', () => {
  it('tags drinks, groceries, food, and other accurately', () => {
    expect(categorizeItemName('Iced Oat Latte')).toBe('Drinks');
    expect(categorizeItemName('Craft Hazy IPA')).toBe('Drinks');
    expect(categorizeItemName('Organic Honeycrisp Apples')).toBe('Groceries');
    expect(categorizeItemName('Pasture Raised Eggs')).toBe('Groceries');
    expect(categorizeItemName('Wagyu Smash Burger')).toBe('Food');
    expect(categorizeItemName('Reusable Tote Bag')).toBe('Other');
  });
});

describe('parseReceiptLines', () => {
  it('parses messy OCR lines, quantities, tax, tip, discount, and preserves bbox', () => {
    const result = parseReceiptLines([
      { text: 'OSTERIA VERDE BISTRO', confidence: 0.95 },
      { text: '2026-12-19 20:42', confidence: 0.92 },
      {
        text: '2x YUZU SPRITZ COCKTAIL ...... $26.00',
        confidence: 0.91,
        bbox: { x: 0.05, y: 0.25, width: 0.9, height: 0.04 },
      },
      {
        text: '1 WAGYU BURGER $19.50 T',
        confidence: 0.88,
        bbox: { x: 0.05, y: 0.3, width: 0.9, height: 0.04 },
      },
      { text: 'SUBTOTAL $45.50', confidence: 0.97 },
      { text: 'PROMO DISCOUNT -$5.00', confidence: 0.93 },
      { text: 'SALES TAX $3.85', confidence: 0.94 },
      { text: 'TIP $9.00', confidence: 0.92 },
      { text: 'TOTAL $53.35', confidence: 0.98 },
      { text: 'THANK YOU', confidence: 0.99 },
    ]);

    expect(result.merchantName).toBe('OSTERIA VERDE BISTRO');
    expect(result.date).toBe('2026-12-19');
    expect(result.items).toHaveLength(2);
    expect(result.items[0].name).toBe('YUZU SPRITZ COCKTAIL');
    expect(result.items[0].quantity).toBe(2);
    expect(result.items[0].unitPriceCents).toBe(1300);
    expect(result.items[0].totalPriceCents).toBe(2600);
    expect(result.items[0].category).toBe('Drinks');

    expect(result.items[1].name).toBe('WAGYU BURGER');
    expect(result.items[1].totalPriceCents).toBe(1950);
    expect(result.items[1].category).toBe('Food');
    expect(result.items[1].bbox).toEqual({ x: 0.05, y: 0.3, width: 0.9, height: 0.04 });

    expect(result.discountCents).toBe(500);
    expect(result.taxCents).toBe(385);
    expect(result.tipCents).toBe(900);
  });

  it('handles comma decimals, Philippine Peso prefixes, and ignores payment noise', () => {
    const result = parseReceiptLines([
      { text: 'CAFE SOLSTICE', confidence: 0.92 },
      { text: '12/24/2026', confidence: 0.9 },
      { text: '1 CARDAMOM BUN 5,25', confidence: 0.85 },
      { text: '1 WAGYU STEAK ₱1,250.00', confidence: 0.95 },
      { text: '2x YUZU SPRITZ PHP 450.50', confidence: 0.93 },
      { text: 'VISA **** 4242 5.25', confidence: 0.99 },
      { text: 'CHANGE 0.00', confidence: 0.99 },
    ]);

    expect(result.date).toBe('2026-12-24');
    expect(result.items).toHaveLength(3);
    expect(result.items[0].totalPriceCents).toBe(525);
    expect(result.items[1].totalPriceCents).toBe(125000);
    expect(result.items[2].totalPriceCents).toBe(45050);
  });

  it('handles whole-peso currency amounts and filters Philippine BIR invoice summary rows', () => {
    const result = parseReceiptLines([
      { text: 'Islandphoto Center, Inc.', confidence: 0.9 },
      { text: 'VAT Reg. TIN 000-124-462', confidence: 0.88 },
      { text: '2x ID Photo Package ₱120', confidence: 0.82 },
      { text: 'Vatable Sales 107.14', confidence: 0.9 },
      { text: 'VAT-Exempt Sales 12.86', confidence: 0.9 },
      { text: 'Add: VAT 12.86', confidence: 0.9 },
      { text: 'Total Amount Due 120.00', confidence: 0.92 },
    ]);

    expect(result.merchantName).toBe('Islandphoto Center, Inc.');
    expect(result.items).toHaveLength(1);
    expect(result.items[0].name).toBe('ID Photo Package');
    expect(result.items[0].quantity).toBe(2);
    expect(result.items[0].totalPriceCents).toBe(12000);
    expect(result.taxCents).toBe(0);
    expect(result.taxIncluded).toBe(true);
    expect(result.printedTotalCents).toBe(12000);
  });

  it('prevents double-counting VAT on Philippine supermarket VAT-inclusive receipts', () => {
    const result = parseReceiptLines([
      { text: 'Self Service Supermarket', confidence: 0.95 },
      { text: 'MAYA HOTCAKE MIX 70.00V', confidence: 0.95 },
      { text: 'CLEAR SHAMPOO 279.00V', confidence: 0.95 },
      { text: 'SANICARE COTTON 38.00V', confidence: 0.95 },
      { text: 'CENTURY TUNA AFRITADA 82.00V', confidence: 0.95 },
      { text: 'HUNTS PORK BEANS 124.00V', confidence: 0.95 },
      { text: 'JOY DISH LIQUID 160.00V', confidence: 0.95 },
      { text: 'CENTURY TUNA ADOBO 84.00V', confidence: 0.95 },
      { text: 'CHEERS TRASH BAG 58.00V', confidence: 0.95 },
      { text: 'Total 895.00', confidence: 0.98 },
      { text: 'Vatable 799.11', confidence: 0.95 },
      { text: 'VAT Amount 95.89', confidence: 0.95 },
    ]);

    expect(result.items).toHaveLength(8);
    expect(result.printedTotalCents).toBe(89500);
    expect(result.taxCents).toBe(0);
    expect(result.taxIncluded).toBe(true);
  });
});

describe('validateVisionPayload', () => {
  it('validates and clamps external Vision AI JSON safely', () => {
    const validated = validateVisionPayload({
      merchantName: '  Solstice Bakery  ',
      date: '2026-12-24',
      tax: 3.12,
      tip: -5, // invalid negative clamped to 0
      discount: 0,
      items: [
        {
          name: 'Oat Latte',
          quantity: 2,
          unitPrice: 6.25,
          totalPrice: 12.5,
          category: 'Drinks',
          confidence: 1.5, // clamped to 1
          bbox: { x: -0.2, y: 0.5, width: 0.8, height: 2.0 },
        },
      ],
    });

    expect(validated.merchantName).toBe('Solstice Bakery');
    expect(validated.taxCents).toBe(312);
    expect(validated.tipCents).toBe(0);
    expect(validated.items).toHaveLength(1);
    expect(validated.items[0].confidence).toBe(1);
    expect(validated.items[0].bbox).toEqual({ x: 0, y: 0.5, width: 0.8, height: 1 });
  });

  it('throws on non-object payload', () => {
    expect(() => validateVisionPayload(null)).toThrow();
    expect(() => validateVisionPayload(['bad'])).toThrow();
  });

  it('zeros double-counted VAT on VAT-inclusive PH receipts and converts box_2d to bbox', () => {
    const validated = validateVisionPayload({
      merchantName: 'Self-Service Supermarket',
      date: '2022-11-09',
      total: 895,
      tax: 95.89,
      tip: 0,
      discount: 0,
      items: [
        {
          name: 'Maya Original Hotcake Mix',
          quantity: 2,
          unitPrice: 35,
          totalPrice: 70,
          category: 'Groceries',
          box_2d: [182, 210, 240, 780],
        },
        { name: 'Clear Shampoo Complete', quantity: 1, unitPrice: 279, totalPrice: 279, category: 'Groceries' },
        { name: 'Sanicare Absorbent Cotton', quantity: 1, unitPrice: 38, totalPrice: 38, category: 'Other' },
        { name: 'Century Tuna Afritada', quantity: 2, unitPrice: 41, totalPrice: 82, category: 'Food' },
        { name: "Hunt's Pork & Beans 390g", quantity: 2, unitPrice: 62, totalPrice: 124, category: 'Food' },
        { name: 'Joy Dishwashing Liquid Anti-Bac', quantity: 2, unitPrice: 80, totalPrice: 160, category: 'Groceries' },
        { name: 'Century Tuna Adobo', quantity: 2, unitPrice: 42, totalPrice: 84, category: 'Food' },
        { name: 'Cheers Trash Bag Black', quantity: 1, unitPrice: 58, totalPrice: 58, category: 'Other' },
      ],
    });

    expect(validated.taxCents).toBe(0);
    expect(validated.taxIncluded).toBe(true);
    expect(validated.printedTotalCents).toBe(89500);
    expect(validated.items[0].bbox).toEqual({
      x: 0.21,
      y: 0.182,
      width: 0.57,
      height: 0.058,
    });
  });

  it('preserves tax on tax-exclusive receipts where total equals items + tax + tip - discount', () => {
    const validated = validateVisionPayload({
      merchantName: 'Osteria Verde',
      date: '2026-12-19',
      total: 53.35,
      tax: 3.85,
      tip: 9.0,
      discount: 5.0,
      items: [
        { name: 'Pasta', quantity: 1, unitPrice: 26, totalPrice: 26, category: 'Food' },
        { name: 'Burger', quantity: 1, unitPrice: 19.5, totalPrice: 19.5, category: 'Food' },
      ],
    });

    expect(validated.taxCents).toBe(385);
    expect(validated.taxIncluded).toBe(false);
    expect(validated.printedTotalCents).toBe(5335);
  });
});
