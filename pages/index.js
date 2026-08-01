import Head from "next/head";
import CryptoProtocolDashboard from "../components/CryptoProtocolDashboard";

export default function Home() {
  return (
    <>
      <Head>
        <title>CGD Capital Research — Protocol Dashboard</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>
      <CryptoProtocolDashboard />
    </>
  );
}
