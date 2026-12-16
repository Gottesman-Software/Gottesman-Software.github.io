import React from "react";

const CONTACT = "mailto:dwayo3@gatech.edu?subject=Gottesman%20Software%20privacy";

// Keep this page in step with the code: analytics and consent live in App.jsx, the game's
// storage in quantum-devil/, and the shared leaderboard in /leaderboard.
const storageRows = [
  ["Cookie choice", "Your choice in the cookie banner", "Up to 180 days"],
  ["Google Analytics cookies (_ga)", "A random ID that tells visits apart; only if you allow analytics", "Up to 180 days, or until you decline"],
  ["SchroSIM Studio", "The circuit you are working on and the colour theme", "Until you clear your browser data"],
  ["LiDMaS+ demo workbench", "Layout, theme and settings", "Until you clear your browser data"],
  ["Quantum Devil", "Player names, scores, progress, the sound setting and, if you join the World board, a random ID", "Until you clear your browser data"],
];

export default function PrivacyPage() {
  const openCookieSettings = () =>
    window.dispatchEvent(new Event("gottesman:open-cookie-preferences"));

  return (
    <article className="privacy-page">
      <header className="privacy-head">
        <p className="eyebrow cyan">Updated 17 December 2026</p>
        <h1>Privacy</h1>
        <p>
          You can read this site, use the studios and play the game without an account. We show no
          ads and sell no data. This page lists what is stored, where it goes and how to remove it.
        </p>
      </header>

      <div className="privacy-body">
        <section>
          <h2>Analytics, only if you allow it</h2>
          <p>
            If you accept analytics, the site loads Google Analytics. It records page views,
            navigation clicks, clicks on links to outside resources, and some actions in the Studio
            and the game, such as opening it. Google also receives technical details such as your
            browser type and approximate location. Advertising features are switched off.
          </p>
          <p>
            If you decline, Google Analytics does not load. If you change your mind, its cookies
            are cleared.
          </p>
          <button className="privacy-button" type="button" onClick={openCookieSettings}>
            Open cookie settings
          </button>
        </section>

        <section>
          <h2>Stored in your browser</h2>
          <p>Apart from the analytics cookies, these stay on your device.</p>
          <div className="privacy-table">
            <table>
              <thead>
                <tr>
                  <th scope="col">Used by</th>
                  <th scope="col">What is stored</th>
                  <th scope="col">How long</th>
                </tr>
              </thead>
              <tbody>
                {storageRows.map(([name, what, time]) => (
                  <tr key={name}>
                    <th scope="row">{name}</th>
                    <td>{what}</td>
                    <td>{time}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section id="game">
          <h2>The Quantum Devil World board</h2>
          <p>
            Scores stay in your browser unless you choose to post them. Posting sends the player
            name you typed, your score on each circuit and a random ID to our leaderboard, which
            runs on Cloudflare. It stores the name, total score, number of circuits cleared, the
            time of the last update and the random ID. The name and score are public.
          </p>
          <p>
            Pick a nickname, not your full name. To delete an entry, open the game in the browser
            you posted from, go to Players and remove it from the World board.
          </p>
          <p>
            The leaderboard checks your IP address for a moment to limit repeated requests. It does
            not save it.
          </p>
        </section>

        <section>
          <h2>Services that receive requests</h2>
          <p>Like any website, these services see your IP address when your browser contacts them.</p>
          <ul>
            <li>
              <strong>GitHub Pages</strong> hosts this site and the studios, and may keep access
              logs.
            </li>
            <li>
              <strong>jsDelivr</strong> delivers the 3D graphics library for LiDMaS+ Studio.
            </li>
            <li>
              <strong>Cloudflare</strong> runs the World board, and is contacted when you view or
              post scores.
            </li>
            <li>
              <strong>Google</strong> receives analytics data, only if you allow it.
            </li>
            <li>
              <strong>Render</strong> hosts the server behind the older LiDMaS+ demo workbench,
              which receives the simulation settings you enter there.
            </li>
          </ul>
          <p>
            Links to GitHub, arXiv, journals and funders lead to sites with their own privacy
            policies.
          </p>
        </section>

        <section>
          <h2>Questions and requests</h2>
          <p>
            If you email us, we receive your address and whatever you write. To ask about your
            data, or to have a World board entry removed when you no longer have the browser you
            used, <a href={CONTACT}>email the research group</a>.
          </p>
        </section>
      </div>
    </article>
  );
}
