import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Permite subir fotos de hasta ~5 MB desde el panel.
    serverActions: { bodySizeLimit: "6mb" },
  },
};

export default nextConfig;
