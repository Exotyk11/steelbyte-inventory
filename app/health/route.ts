// @ts-nocheck
import {NextResponse} from 'next/server';import {one} from '@/lib/core';
export const runtime='nodejs';export const dynamic='force-dynamic';
export function GET(){one('SELECT 1 x');return NextResponse.json({ok:true});}
