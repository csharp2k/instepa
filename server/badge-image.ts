// Badge image generation — SPEC/STUB. At session end (and series end),
// render the badge picture server-side (e.g. satori/resvg or canvas):
// cover art, gold medallion X/Y, "Wow, I achieved X of Y!", title, host,
// progress dots, Instepa brand/date, real QR to instepa.app/a/<slug>.
// Export square (1080x1080) + story (1080x1920) to Supabase Storage,
// save URLs on badges row. Earned badges persist after Exit.
export async function generateBadgeImages(_badgeId: string): Promise<{ square: string; story: string }> {
  throw new Error('TODO: implement renderer + storage bucket');
}
