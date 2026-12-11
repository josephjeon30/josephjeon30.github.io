// SHA-256 and Bitcoin mining. The markup is here; what makes it work is in lib/pages/sha256.js,
// which finds these elements by id once they are on screen.

import { memo, useEffect } from 'react'

import { init } from '@/lib/pages/sha256.js'
import { T } from '@/site/content'
import { Layout, mount } from '@/site/Layout'

import './sha256.css'

import content from '../../../content/sha256.json'

const DOC = 'content/sha256.json'

// Never re-rendered: the script fills in and changes these elements itself.
const Body = memo(function Body() {
  return (
    <>
      <p className="toc">
        <a href="#u1">1. Padding</a>
        {" · "}
        <a href="#u2">2. Message schedule</a>
        {" · "}
        <a href="#u3">3. The 64 rounds</a>
        {" · "}
        <a href="#u4">4. The hash</a>
        {" · "}
        <a href="#u5">5. Avalanche</a>
        {" · "}
        <a href="#u6">6. Mining</a>
        {" · "}
        <a href="#u7">7. The chain</a>
      </p>
      <div className="card-box">
        <div className="controls" style={{ marginBottom: "6px" }}>
          <label className="grow">
            {"Message "}
            <input type="text" id="msg" defaultValue="hello" maxLength={120} autoComplete="off" spellCheck="false" />
          </label>
        </div>
        <p className="mono small wrapany" id="topHash" style={{ margin: "0" }} />
        <div className="controls" id="blkPick" style={{ margin: "10px 0 0" }} hidden />
      </div>
      {/* 1 */}
      <section className="unit" id="u1">
        <h2>1. Bytes and padding</h2>
        <p>
          {"SHA-256 works on 512-bit blocks, so the message is padded to fit: a single "}
          <b>1</b>
          {" bit, then "}
          <b>0</b>
          {" bits, then the message length as a 64-bit number in the last 8 bytes. The 1 bit lands at the top of a fresh byte, which is why it shows up as "}
          <code>80</code>
          {" (binary 1000 0000)."}
        </p>
        <div className="card-box">
          <div className="chips" id="chips" />
          <div id="blocks" />
          <div className="legend">
            <span>
              <span className="tag b1 k1">6f</span>
              {" message"}
            </span>
            {" "}
            <span>
              <span className="tag b2 k2">80</span>
              {" the 1 bit"}
            </span>
            {" "}
            <span>
              <span className="tag" style={{ color: "var(--dim)" }}>00</span>
              {" zero padding"}
            </span>
            {" "}
            <span>
              <span className="tag b3 k3">28</span>
              {" length in bits"}
            </span>
          </div>
          <p className="closeup" id="closeup" />
          <p className="cap" id="padInfo" />
          <div className="controls" style={{ margin: "10px 0 0" }}>
            <button className="py-run" id="padReplay" type="button">Replay</button>
          </div>
        </div>
      </section>
      {/* 2 */}
      <section className="unit" id="u2">
        <h2>2. The message schedule</h2>
        <p>The block's sixteen 32-bit words become W[0] to W[15]. Each later word mixes four earlier ones, with sums wrapping at 2³²:</p>
        <p className="mono small">
          {"W[t] = "}
          <span className="k4">σ1(W[t−2])</span>
          {" + "}
          <span className="k3">W[t−7]</span>
          {" + "}
          <span className="k2">σ0(W[t−15])</span>
          {" + "}
          <span className="k1">W[t−16]</span>
        </p>
        <p>σ0 and σ1 each take a word, rotate or shift it three different ways, and XOR the results, so every input bit lands in three places.</p>
        <div className="card-box" id="schedCard">
          <div className="controls">
            <button className="py-run" id="sPlay" type="button">Play</button>
            {" "}
            <button className="py-run" id="sStep" type="button">Step</button>
            {" "}
            <button className="py-run" id="sReset" type="button">Reset</button>
            {" "}
            <label>
              {"Speed "}
              <input type="range" id="sSpeed" min="1" max="5" step="1" defaultValue="3" />
            </label>
          </div>
          <div className="scroll">
            <div className="wgrid" id="wgrid" />
          </div>
          <div className="calc" id="sCalc" />
          <div className="bitpanels" id="sBits" />
        </div>
      </section>
      {/* 3 */}
      <section className="unit" id="u3">
        <h2>3. The 64 rounds</h2>
        <p>
          {"The state is eight 32-bit words, "}
          <b>a</b>
          {" to "}
          <b>h</b>
          {". It starts from fixed constants: the fractional parts of √2, √3, √5, √7, … Each round computes two values from the current words, shifts every word one place to the right, and puts new values in at "}
          <b>a</b>
          {" and "}
          <b>e</b>
          {". K[t] is a per-round constant taken from the cube roots of the first 64 primes."}
        </p>
        <div className="card-box" id="roundCard">
          <div className="controls">
            <button className="py-run" id="rPlay" type="button">Play</button>
            {" "}
            <button className="py-run" id="rStep" type="button">Step</button>
            {" "}
            <button className="py-run" id="rReset" type="button">Reset</button>
            {" "}
            <label>
              {"Round "}
              <input type="range" id="rScrub" min="0" max="64" step="1" defaultValue="0" />
              {" "}
              <span className="num" id="rOut">0</span>
              {"/64"}
            </label>
            {" "}
            <label>
              {"Speed "}
              <input type="range" id="rSpeed" min="1" max="5" step="1" defaultValue="2" />
            </label>
          </div>
          <div className="scroll">
            <div className="regwrap">
              <div className="reglabels">
                <span className="k2">a</span>
                <span className="k2">b</span>
                <span className="k2">c</span>
                <span className="k3">d</span>
                <span className="k1">e</span>
                <span className="k1">f</span>
                <span className="k1">g</span>
                <span className="k1">h</span>
              </div>
              <div className="regs" id="regs" />
              <div className="regnote">
                <span className="k2">feed T2</span>
                <span className="k3">+T1 → e</span>
                <span className="k1">feed T1</span>
              </div>
            </div>
          </div>
          <div className="calc" id="rCalc" />
          <details>
            <summary>Bit view of Ch and Maj</summary>
            <div className="bitpanels" id="rBits" />
            <p className="cap">
              {"Ch: each bit of e chooses the matching bit of "}
              <span className="k2">f</span>
              {" (where e is 1) or "}
              <span className="k4">g</span>
              {" (where e is 0). Maj: each output bit is whichever value at least two of a, b, c share."}
            </p>
          </details>
          <div className="histlabels">
            <span>a</span>
            <span>b</span>
            <span>c</span>
            <span>d</span>
            <span>e</span>
            <span>f</span>
            <span>g</span>
            <span>h</span>
          </div>
          <canvas id="hist" width="256" height="65" />
          <p className="cap">Each row is the full 256-bit state after one more round, top to bottom. The diagonal streaks are words sliding from a towards d and from e towards h.</p>
        </div>
      </section>
      {/* 4 */}
      <section className="unit" id="u4">
        <h2>4. Feed-forward and the hash</h2>
        <p>After round 64, the working words are added back onto the state the block started with. Without this step every round could be run backwards. With it, undoing a block means already knowing the value you are looking for. The eight sums become the starting state for the next block, and after the last block they are the hash.</p>
        <div className="card-box" id="ffCard">
          <div className="ff" id="ff" />
          <p className="hashline" id="ffHash" />
          <p className="okmsg" id="ffOk" />
          <div className="controls" style={{ margin: "6px 0 0" }}>
            <button className="py-run" id="ffReplay" type="button">Replay</button>
          </div>
        </div>
      </section>
      {/* 5 */}
      <section className="unit" id="u5">
        <h2>5. Avalanche</h2>
        <p>Flip one bit of the message and about half of the output bits change, with no pattern to which ones. This is why the only way to get a hash with a particular property is to keep trying inputs. Click any bit to flip it.</p>
        <div className="card-box" id="avaCard">
          <div className="mbits" id="mbits" />
          <div className="controls" style={{ margin: "12px 0 0" }}>
            <button className="py-run" id="avaRand" type="button">Flip a random bit</button>
          </div>
          <div className="pair" id="avaPair" />
          <div className="dgrid" id="dgrid" />
          <p className="cap" id="avaCount" />
          <div className="bars" id="bars" />
          <p className="cap">Bits of the working state that differ after each of the 64 rounds. A flipped bit in word W[i] first enters at round i, then spreads to about half the state within a few rounds.</p>
        </div>
      </section>
      {/* 6 */}
      <section className="unit" id="u6">
        <h2>6. Mining</h2>
        <p>
          {"A Bitcoin block header is 80 bytes: a version, the previous block's hash, a fingerprint of the transactions, a timestamp, the difficulty and a free number called the "}
          <b>nonce</b>
          {". The header is hashed twice, and the block only counts if the result is below a target. Nobody can steer the hash, so a miner changes the nonce and tries again."}
        </p>
        <p>
          {"Here the target is \"the first "}
          <i>d</i>
          {" bits are zero\", so every attempt wins with probability 1 in 2"}
          <sup>d</sup>
          {", no matter how many came before."}
        </p>
        <div className="card-box" id="mineCard">
          <div className="controls">
            <label className="grow">
              {"Transactions "}
              <input type="text" id="mData" defaultValue="Alice pays Bob 1 BTC" maxLength={80} autoComplete="off" spellCheck="false" />
            </label>
          </div>
          <div className="controls">
            <label>
              {"Difficulty "}
              <input type="range" id="mBits" min="4" max="24" step="1" defaultValue="20" />
              {" "}
              <span className="num" id="mBitsOut">20</span>
              {" zero bits"}
            </label>
            {" "}
            <label>
              <input type="checkbox" id="mSlow" />
              {" Slow motion"}
            </label>
            {" "}
            <button className="py-run" id="mGo" type="button">Mine</button>
          </div>
          <div className="hdr" id="mHdr" />
          <div className="target">
            <span>target</span>
            <span id="mTarget" />
            {" "}
            <span>hash</span>
            <span id="mHash" />
          </div>
          <p className="verdict no" id="mVerdict" />
          <div className="stats">
            <span>
              {"attempts "}
              <span className="num" id="mTries">0</span>
            </span>
            {" "}
            <span>
              {"rate "}
              <span className="num" id="mRate">0</span>
              {"/s"}
            </span>
            {" "}
            <span>
              {"expected "}
              <span className="num" id="mExp" />
            </span>
          </div>
          <div className="log" id="mLog" />
          <p className="cap">Simplified from the real thing: Bitcoin stores the header fields little-endian, builds the Merkle root from a tree of transactions, and currently needs about 80 leading zero bits, which takes the whole network around ten minutes.</p>
        </div>
      </section>
      {/* 7 */}
      <section className="unit" id="u7">
        <h2>7. The chain</h2>
        <p>Every header contains the previous block's hash. Edit the data in an early block: its hash changes, it no longer meets the target, and every block after it points at a hash that no longer exists. Repairing the history means redoing the work for that block and for all the blocks after it, while everyone else keeps extending the original chain.</p>
        <div className="card-box" id="chainCard">
          <div className="chain" id="chain" />
          <div className="controls" style={{ margin: "12px 0 0" }}>
            <button className="py-run" id="chFix" type="button">Re-mine broken blocks</button>
            {" "}
            <span className="muted small">Each block needs 18 zero bits, about 262,000 attempts.</span>
          </div>
        </div>
      </section>
    </>
  )
})

function Sha256() {
  useEffect(() => { init() }, [])
  return (
    <Layout>
      <div className="legacy">
        <header className="post-header">
          <T doc={DOC} k="title" as="h1" />
          <T doc={DOC} k="intro" as="div" className="post-meta" />
        </header>
        <Body />
      </div>
    </Layout>
  )
}

mount(<Sha256 />, { [DOC]: content })
