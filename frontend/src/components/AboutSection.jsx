
import React from 'react';
import { IconSparkle } from './Icons';
import speakerPodiumImg from '../assets/speaker-podium.jpg';

export const AboutSection = () => {
  return (
    <section id="about" className="about-section">
      <div className="container">
        <div className="about-grid">
          {/* Left Column: Brand Story & Mission */}
          <div className="about-story-col">
            <span className="section-tag">About MVR</span>
            <h2 className="section-title">
              "தமிழ் மாமணி" - மதுரை வெ. இராமகிருஷ்ணன்
              <span className="about-degrees-pill">MCA MBA MA</span>
            </h2>

            <div className="about-roles-row">
              <span className="about-role-pill">தன்னம்பிக்கை பேச்சாளர்</span>
              <span className="about-role-pill">வாழ்வியல் ஆலோசகர்</span>
              <span className="about-role-pill">பாடலாசிரியர்</span>
              <span className="about-role-pill">கவிஞர் &amp; எழுத்தாளர்</span>
            </div>

            <p className="about-lead">
              விஜய் டிவி, சன் டிவி (இந்த நாள் இனிய நாள்) மற்றும் கலைஞர் டிவி நிகழ்வுகளில் 20 வருடமாய் தமிழ் மேடைகளில் பயணித்து வரும் பிரபல தன்னம்பிக்கை மற்றும் நகைச்சுவை பேச்சாளர்.
            </p>

            <p className="about-text">
              காத்திருங்கள் காதலிப்போம், ஒரு நிமிடக்கதை, கதைப்போமா, ஒரு நிமிட கவிதை, விழுமுன் எழுமின் உள்ளிட்ட 5 நூல்களின் ஆசிரியர்; தமிழ் இளவல், 60 நொடி அரசன் போன்ற பட்டங்களைப் பெற்றவர்.
            </p>

            <div className="about-cta-row">
              <a href="#booking" className="btn btn-primary">
                Book a Speaking Session
              </a>
              <a href="#services" className="btn btn-navy">
                Explore Programs
              </a>
            </div>
          </div>

          {/* Right Column: Speaker Stage Photo */}
          <div className="about-card-col">
            <div className="about-photo-card">
              <img
                src={speakerPodiumImg}
                alt="தமிழ் மாமணி மதுரை வெ. இராமகிருஷ்ணன் மேடை உரை"
                className="about-speaker-podium-img"
              />
              <div className="about-photo-overlay">
                <span className="about-photo-badge">
                  <IconSparkle size={14} />
                  <span>20 வருட மேடைப் பயணம்</span>
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
