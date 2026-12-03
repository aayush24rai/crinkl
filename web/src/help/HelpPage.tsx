import { Link } from 'react-router-dom';
import { Page } from '../ui';
import { OpenPage } from './OpenPage';

const OWNER = 'the person who set up your Crinkl account';

function HelpContent() {
  return (
    <Page title="Help">
      <section className="help-section">
        <h2>Taking good photos</h2>
        <ul>
          <li>Fill the photo with just the receipt, on a plain surface, with all four edges showing.</li>
          <li>
            Keep cards and other papers out of the photo. Where the app finds the receipt, it keeps only the outlined part
            around it; if it can't, the whole photo is kept. Either way it is sharp enough to read.
          </li>
          <li>iPhone (HEIC) photos work in Chrome, Edge and Safari. You don't need to convert them first.</li>
          <li>
            In a browser that can't open iPhone (HEIC) photos, like Firefox, set the iPhone to Most Compatible: open the
            Settings app, then Camera, then Formats.
          </li>
        </ul>
      </section>
      <section className="help-section">
        <h2>Check every field before you confirm</h2>
        <p>
          Crinkl reads each receipt and fills in what it can, but it makes mistakes. Check the vendor, date, total and
          payment method against the paper receipt. Once you confirm a receipt, it can't be changed.
        </p>
        <p>
          Check the photo too: it is the record that's kept. It must show the whole receipt, and every number must be
          readable. If it doesn't, delete the receipt and take the photo again, closer or in better light.
        </p>
      </section>
      <section className="help-section">
        <h2>Download for a spreadsheet</h2>
        <p>
          On Receipts, Download CSV saves the confirmed receipts that match your search, for Excel or QuickBooks. The
          file is made in your browser. A vendor or client name that a spreadsheet could run as a formula gets an
          apostrophe in front, so it is read as text. The file is not encrypted: keep it somewhere safe and delete it
          when you're done.
        </p>
        <p>
          Download yearly archive, at the bottom of Receipts, saves one ZIP file per client and year: the confirmed
          receipt photos, an index, a README describing the system, and checksums to check the files. A receipt with no
          date goes in the year it was uploaded. It needs Chrome or Edge on a computer.
        </p>
      </section>
      <section className="help-section">
        <h2>What Crinkl stores</h2>
        <ul>
          <li>
            A cleaned copy of each photo: shrunk, turned black and white, cropped, and saved again without location
            data. The original photo is never uploaded.
          </li>
          <li>The receipt details: vendor, date and total.</li>
          <li>The payment method, the card type, and only the last 4 digits of a card. Never the full card number.</li>
        </ul>
      </section>
      <section className="help-section">
        <h2>Where it is stored</h2>
        <p>Photos and receipt details are stored in Supabase, in the US. The app itself is delivered by Cloudflare.</p>
      </section>
      <section className="help-section">
        <h2>Who can see it</h2>
        <p>Your firm's staff, and {OWNER}, who has admin access for support.</p>
      </section>
      <section className="help-section">
        <h2>No AI or outside services</h2>
        <p>No AI or outside service reads your receipts. Crinkl reads them in your own browser.</p>
      </section>
      <section className="help-section">
        <h2>Keep the paper receipts</h2>
        <p>Crinkl has no backups yet. Keep the paper receipts.</p>
      </section>
      <section className="help-section">
        <h2>Help with your account</h2>
        <p>
          You can delete a receipt you haven't confirmed yet. To delete a confirmed receipt, or if you forget your
          password or lose your phone, contact {OWNER}.
        </p>
      </section>
      <section className="help-section">
        <h2>Open-source software</h2>
        <p>
          Crinkl is built with open-source software. <Link to="/licenses">Licenses</Link> lists each part and its
          license.
        </p>
      </section>
    </Page>
  );
}

export function HelpPage() {
  return (
    <OpenPage>
      <HelpContent />
    </OpenPage>
  );
}
