#!/usr/bin/env node
/**
 * Local password hash generator for Ash & Treasures Admin Panel.
 * Generates a bcrypt (cost 12) hash suitable for ADMIN_PASSWORD_HASH.
 *
 * Usage:
 *   node scripts/hash-password.mjs "YourStrongPassword"
 */
import bcrypt from 'bcryptjs';

const password = process.argv[2];

if (!password || password.length < 10) {
  console.error('Usage: node scripts/hash-password.mjs "YourStrongPassword" (min. 10 characters)');
  process.exit(1);
}

const SALT_ROUNDS = 12;
const hash = bcrypt.hashSync(password, SALT_ROUNDS);
console.log(hash);
