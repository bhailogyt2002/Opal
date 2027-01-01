import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { S3Client, PutObjectCommand } from "npm:@aws-sdk/client-s3@3.658.0";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const formData = await req.formData();
    const file = formData.get('file') as File;
    const path = formData.get('path') as string;

    if (!file || !path) {
      return new Response(JSON.stringify({ error: 'File and path are required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const S3_ENDPOINT = Deno.env.get("S3_ENDPOINT");
    const BUCKET_NAME = Deno.env.get("BUCKET_NAME");
    const ACCESS_KEY_ID = Deno.env.get("ACCESS_KEY_ID");
    const SECRET_ACCESS_KEY = Deno.env.get("SECRET_ACCESS_KEY");

    const cleanEndpoint = (S3_ENDPOINT || "s3.us-east-005.backblazeb2.com").replace(/^https:\/\//, '').replace(/\/$/, '');
    const formattedEndpoint = `https://${cleanEndpoint}`;

    const storage = new S3Client({
      region: "us-east-005",
      endpoint: formattedEndpoint,
      forcePathStyle: true,
      credentials: {
        accessKeyId: ACCESS_KEY_ID || "",
        secretAccessKey: SECRET_ACCESS_KEY || "",
      },
    });

    const bytes = new Uint8Array(await file.arrayBuffer());

    await storage.send(new PutObjectCommand({
      Bucket: BUCKET_NAME,
      Key: path,
      Body: bytes,
      ContentType: file.type,
    }));

    const publicUrl = `${formattedEndpoint}/${BUCKET_NAME}/${path}`;

    return new Response(JSON.stringify({ url: publicUrl }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 200,
    });
  } catch (error: any) {
    return new Response(JSON.stringify({ error: error.message }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 500,
    });
  }
});