import React, { useState } from 'react';
import {
  IconSparkle,
  IconPlay,
  IconExternalLink,
  IconClose,
  IconClock,
  IconYoutube,
  IconInstagram,
  IconFacebook
} from './Icons';
import speakerMvrImg from '../assets/speaker-mvr.jpg';
import pattimandramImg from '../assets/pattimandram-special.jpg';
import mahabharathamImg from '../assets/mahabharatham-special.jpg';
import kodumbalurImg from '../assets/kodumbalur-temple.jpg';
import marriageWisdomImg from '../assets/marriage-wisdom.jpg';
import reelDfKG8G6gMgIImg from '../assets/reel-dfkg8g6gmgi.jpg';
import reelDe6SWNDFNiMImg from '../assets/reel-de6swndfnim.jpg';

export const MediaSection = () => {
  const [activeTab, setActiveTab] = useState('all');
  const [activeVideoModal, setActiveVideoModal] = useState(null);
  const [isPlayingVideo, setIsPlayingVideo] = useState(false);

  const openVideoModal = (video, autoPlay = false) => {
    setActiveVideoModal(video);
    setIsPlayingVideo(autoPlay && Boolean(video.youtubeId));
  };

  const closeVideoModal = () => {
    setActiveVideoModal(null);
    setIsPlayingVideo(false);
  };

  // YouTube Speech Video Highlights
  const videoReels = [
    {
      id: 'pattimandram-special',
      title: 'சுதந்திர தின சிறப்பு பட்டிமன்றம் — நடுவர்: மதுரை வெ.இராமகிருஷ்ணன்',
      event: 'சுதந்திர தின சிறப்பு பட்டிமன்றம் — ஆதித்யா டிவி (Adithya TV)',
      duration: '14:20 min',
      badge: 'YouTube Video',
      platform: 'youtube',
      youtubeId: 'u1xtTwJ9ujk',
      url: 'https://youtu.be/u1xtTwJ9ujk?si=oiEdYgHyVyUHyXDt',
      image: pattimandramImg,
      description: 'ஆதித்யா டிவி புகழ் தமிழ் இலவல் மதுரை வெ.இராமகிருஷ்ணன் அவர்கள் நடுவராகப் பங்கேற்ற சுதந்திர தின சிறப்பு பட்டிமன்றம்: சுதந்திர இந்தியாவில் சோஷியல் மீடியா - அறிவை வளர்க்கிறதா? அடிமையாக்குகிறதா?',
      thumbnailGradient: 'linear-gradient(135deg, #1f0b0b 0%, #7f1d1d 50%, #0a1128 100%)',
      previewQuote: ''
    },
    {
      id: 'mahabharatham-sakuni-krishnan',
      title: 'எப்பொழுதும் சகுனியை நினைக்கும் கிருஷ்ணன்..! மகாபாரதத்தின் சுவாரசியமான நிகழ்வு',
      event: 'மகாபாரத சிந்தனை உரை — மதுரை வெ.இராமகிருஷ்ணன்',
      duration: '09:03 min',
      badge: 'YouTube Video',
      platform: 'youtube',
      youtubeId: 'UWV5kyIYWfQ',
      url: 'https://youtu.be/UWV5kyIYWfQ?si=jdfLKvAU9dZcRlsV',
      image: mahabharathamImg,
      description: 'மதுரை வெ.இராமகிருஷ்ணன் அவர்களின் ஆன்மீக & வாழ்வியல் சிந்தனை உரை: எப்பொழுதும் சகுனியை நினைக்கும் கிருஷ்ணன்..! மகாபாரதத்தின் சுவாரசியமான நிகழ்வு மற்றும் அதன் ஆழமான படிப்பினைகள்.',
      thumbnailGradient: 'linear-gradient(135deg, #1f0b0b 0%, #4a1d05 50%, #0a1128 100%)',
      previewQuote: ''
    },
    {
      id: 'kodumbalur-temple-truth',
      title: 'கொடும்பாளூர் பெருமாள் கோவிலில் மறைந்திருக்கும் உண்மை..!',
      event: 'வரலாற்று சிந்தனை உரை — மதுரை வெ.இராமகிருஷ்ணன்',
      duration: '08:26 min',
      badge: 'YouTube Video',
      platform: 'youtube',
      youtubeId: 'wG8TSorDUv0',
      url: 'https://youtu.be/wG8TSorDUv0?si=AD7HD2Uwkfho609X',
      image: kodumbalurImg,
      description: 'சோழர்களின் வரலாற்றுச் சிறப்புமிக்க கொடும்பாளூர் பெருமாள் கோவிலின் மறைந்திருக்கும் உண்மைகள் மற்றும் சிற்பக்கலை அற்புதங்கள் குறித்த மதுரை வெ.இராமகிருஷ்ணன் அவர்களின் பிரத்யேக உரை.',
      thumbnailGradient: 'linear-gradient(135deg, #072a38 0%, #0f4b5f 50%, #0a1128 100%)',
      previewQuote: ''
    },
    {
      id: 'marriage-life-wisdom',
      title: 'திருமணமானவர்கள் கண்டிப்பாக பார்க்க வேண்டிய காணொளி!',
      event: 'வாழ்வியல் சிந்தனை உரை — மதுரை வெ.இராமகிருஷ்ணன்',
      duration: '25:37 min',
      badge: 'YouTube Video',
      platform: 'youtube',
      youtubeId: 'F6e-J48YHjg',
      url: 'https://youtu.be/F6e-J48YHjg?si=m8GhxT8VKfuDPJKG',
      image: marriageWisdomImg,
      description: 'திருமண வாழ்க்கை, தம்பதியர் ஒற்றுமை, இல்லற மேன்மை மற்றும் வாழ்வியல் வழிகாட்டுதல் குறித்து மதுரை வெ.இராமகிருஷ்ணன் அவர்களின் ஆழ்ந்த சிந்தனை உரை.',
      thumbnailGradient: 'linear-gradient(135deg, #1f0b0b 0%, #3b1020 50%, #0a1128 100%)',
      previewQuote: ''
    }
  ];

  // Instagram Motivational Reels
  const instagramReels = [
    {
      id: 'ig-kuyil-oru-nimidak-kathai',
      title: 'ஒரு நிமிடக் கதை: உங்கள் குழந்தைக்குள் இருக்கும் குயிலைத் தேடுங்கள்!',
      event: 'Instagram Reel • ஒரு நிமிடக் கதை (Daily Wisdom)',
      duration: '01:00 min',
      badge: 'Instagram Reel',
      platform: 'instagram',
      url: 'https://www.instagram.com/reel/DfKG8G6gMgI/?utm_source=ig_web_copy_link&obrf=MzRlODBiNWFlZA==&srtk=MzRlODBiNWFlZA==',
      image: reelDfKG8G6gMgIImg,
      isVertical: true,
      views: '520K+ Plays',
      language: 'தமிழ்',
      description: 'குழந்தைகளின் தனித்துவமான திறமைகளை இனம் கண்டு, அவர்களை நேர்மறையாக வழிநடத்துவது குறித்த மதுரை வெ.இராமகிருஷ்ணன் அவர்களின் இதயத்தைத் தொடும் ஒரு நிமிடக் கதை.',
      thumbnailGradient: 'linear-gradient(135deg, #833ab4 0%, #fd1d1d 50%, #fcb045 100%)',
      previewQuote: ''
    },
    {
      id: 'ig-kalam-incident-discovery',
      title: 'இதுதான் சிறந்த கண்டுபிடிப்பு — அப்துல் கலாம் சொன்ன அழகான சம்பவம்',
      event: 'Instagram Reel • உத்வேக உரை (Dr. APJ Abdul Kalam Special)',
      duration: '00:58 min',
      badge: 'Instagram Reel',
      platform: 'instagram',
      url: 'https://www.instagram.com/reel/De6SWNDFNiM/?utm_source=ig_web_copy_link',
      image: reelDe6SWNDFNiMImg,
      isVertical: true,
      views: '410K+ Plays',
      language: 'தமிழ்',
      description: 'பாரத ரத்னா டாக்டர் ஏ.பி.ஜே. அப்துல் கலாம் அவர்களின் வாழ்வில் நடந்த அழகான நெகிழ்ச்சியான சம்பவம் மற்றும் வாழ்வின் மிகச்சிறந்த கண்டுபிடிப்பு குறித்த மதுரை வெ.இராமகிருஷ்ணன் அவர்களின் உத்வேக உரை.',
      thumbnailGradient: 'linear-gradient(135deg, #405de6 0%, #833ab4 50%, #e1306c 100%)',
      previewQuote: ''
    }
  ];

  const renderYoutubeCard = (reel, isClone = false) => {
    const interactiveTab = isClone ? -1 : 0;

    return (
      <div key={isClone ? `${reel.id}-clone` : reel.id} className="media-reel-card">
        {/* Thumbnail / Visual Backdrop */}
        <div
          className="media-reel-poster"
          style={{ background: reel.thumbnailGradient }}
          onClick={() => openVideoModal(reel, Boolean(reel.youtubeId))}
          role="button"
          tabIndex={interactiveTab}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              openVideoModal(reel, Boolean(reel.youtubeId));
            }
          }}
          aria-label={`Play highlight reel: ${reel.title}`}
        >
          {reel.image && (
            <img
              src={reel.image}
              alt={reel.title}
              className="reel-poster-image"
            />
          )}
          <div className={`reel-poster-overlay ${reel.image ? 'has-poster-image' : ''}`}>
            <div className="reel-play-btn-pulse">
              <div className="reel-play-icon-wrap">
                <IconPlay size={18} className="play-triangle" />
              </div>
            </div>
          </div>

          {reel.duration && (
            <div className="reel-top-badges reel-top-badges-end">
              <span className="reel-duration-tag">
                <IconClock size={11} style={{ display: 'inline', marginRight: 4 }} />
                {reel.duration}
              </span>
            </div>
          )}
        </div>

        {/* Card Body */}
        <div className="media-reel-body">
          <h4
            className="media-reel-heading"
            title={reel.title}
            onClick={() => openVideoModal(reel, Boolean(reel.youtubeId))}
          >
            {reel.title}
          </h4>
          <div className="media-reel-footer">
            <button
              type="button"
              className="btn-reel-play-action"
              tabIndex={interactiveTab}
              onClick={() => openVideoModal(reel, Boolean(reel.youtubeId))}
            >
              <IconPlay size={14} />
              <span>Watch</span>
            </button>
            <a
              href={reel.url}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-reel-external-yt"
              tabIndex={interactiveTab}
              title="Watch on YouTube"
            >
              <IconYoutube size={13} />
              <span>YouTube</span>
              <IconExternalLink size={11} />
            </a>
          </div>
        </div>
      </div>
    );
  };

  return (
    <section id="media" className="media-section" aria-label="Media Highlights Gallery">
      <div className="container">
        {/* Section Header */}
        <div className="section-header">
          <span className="section-tag">
            <IconSparkle size={14} style={{ display: 'inline', marginRight: 6, verticalAlign: 'middle' }} />
            Media Gallery
          </span>
          <h2 className="section-title">Media Highlights</h2>

        </div>

        {/* Official Social Channels Connect Bar */}
        <div className="media-channels-wrapper">
          <div
            className="media-channels-connect-bar"
            role="region"
            aria-label="Official Social Channels"
          >
            <a
              href="https://www.youtube.com/@MaduraiRamakrishnan"
              target="_blank"
              rel="noopener noreferrer"
              className="channel-card channel-youtube"
              aria-label="Visit Madurai V Ramakrishnan Official YouTube Channel"
            >
              <div className="channel-icon-wrap yt-wrap">
                <IconYoutube size={22} />
              </div>
              <div className="channel-info">
                <span className="channel-sub">YouTube</span>
                <h4 className="channel-name">Madurai V Ramakrishnan</h4>
              </div>
              <span className="btn-channel-action">
                <span>Watch</span>
                <IconExternalLink size={12} />
              </span>
            </a>

            <a
              href="https://www.instagram.com/madurai.ramakrishnan?cplk=MXRrNHkycnE4ZnRrZg=="
              target="_blank"
              rel="noopener noreferrer"
              className="channel-card channel-instagram"
              aria-label="Visit Madurai V Ramakrishnan Official Instagram"
            >
              <div className="channel-icon-wrap ig-wrap">
                <IconInstagram size={20} />
              </div>
              <div className="channel-info">
                <span className="channel-sub">Instagram</span>
                <h4 className="channel-name">@madurai.ramakrishnan</h4>
              </div>
              <span className="btn-channel-action">
                <span>Follow</span>
                <IconExternalLink size={12} />
              </span>
            </a>

            <a
              href="https://www.facebook.com/madurai.ramakrishnan"
              target="_blank"
              rel="noopener noreferrer"
              className="channel-card channel-facebook"
              aria-label="Visit Madurai V Ramakrishnan Official Facebook Page"
            >
              <div className="channel-icon-wrap fb-wrap">
                <IconFacebook size={20} />
              </div>
              <div className="channel-info">
                <span className="channel-sub">Facebook</span>
                <h4 className="channel-name">@madurai.ramakrishnan</h4>
              </div>
              <span className="btn-channel-action">
                <span>Follow</span>
                <IconExternalLink size={12} />
              </span>
            </a>
          </div>
        </div>

        {/* Tab Controls */}
        <div className="media-filter-tabs" role="tablist" aria-label="Media Categories">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'all'}
            className={`media-tab-btn ${activeTab === 'all' ? 'active' : ''}`}
            onClick={() => setActiveTab('all')}
          >
            All Media
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'youtube'}
            className={`media-tab-btn ${activeTab === 'youtube' ? 'active' : ''}`}
            onClick={() => setActiveTab('youtube')}
          >
            <IconYoutube size={16} className="tab-icon-yt" />
            <span>YouTube Videos ({videoReels.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'instagram'}
            className={`media-tab-btn ${activeTab === 'instagram' ? 'active' : ''}`}
            onClick={() => setActiveTab('instagram')}
          >
            <IconInstagram size={16} className="tab-icon-ig" />
            <span>Instagram Reels ({instagramReels.length})</span>
          </button>
        </div>

        {/* 1. YOUTUBE SPEECH VIDEOS SECTION */}
        {(activeTab === 'all' || activeTab === 'youtube') && (
          <div className="media-block">
            <div className="media-block-header">
              <div className="media-block-title-wrap">
                <h3 className="media-block-title">Featured YouTube Speeches</h3>
              </div>
            </div>

            <div className="media-marquee-viewport" aria-label="Featured YouTube Speeches Carousel">
              <div className="media-marquee-track">
                <div className="media-marquee-group">
                  {videoReels.map((reel) => renderYoutubeCard(reel, false))}
                </div>
                <div className="media-marquee-group" aria-hidden="true">
                  {videoReels.map((reel) => renderYoutubeCard(reel, true))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 2. INSTAGRAM REELS SECTION */}
        {(activeTab === 'all' || activeTab === 'instagram') && (
          <div className="media-block">
            <div className="media-block-header">
              <div className="media-block-title-wrap">
                <h3 className="media-block-title">Instagram Reels</h3>
              </div>
            </div>

            <div className="media-reels-grid">
              {instagramReels.map((reel) => (
                <div key={reel.id} className="media-reel-card reel-card-instagram">
                  {/* Thumbnail / Visual Backdrop */}
                  <div
                    className="media-reel-poster"
                    style={{ background: reel.thumbnailGradient }}
                    onClick={() => openVideoModal(reel, false)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        openVideoModal(reel, false);
                      }
                    }}
                    aria-label={`Play Instagram reel: ${reel.title}`}
                  >
                    {reel.image && (
                      reel.isVertical ? (
                        <div className="reel-poster-vertical-wrap">
                          <div
                            className="reel-poster-blur-bg"
                            style={{ backgroundImage: `url(${reel.image})` }}
                          />
                          <img
                            src={reel.image}
                            alt={reel.title}
                            className="reel-poster-image-vertical"
                          />
                        </div>
                      ) : (
                        <img
                          src={reel.image}
                          alt={reel.title}
                          className="reel-poster-image"
                        />
                      )
                    )}

                    <div className={`reel-poster-overlay ${reel.image ? 'has-poster-image' : ''}`}>
                      <div className="reel-play-btn-pulse">
                        <div className="reel-play-icon-wrap ig-play-wrap">
                          <IconPlay size={18} className="play-triangle" />
                        </div>
                      </div>
                    </div>

                    {reel.duration && (
                      <div className="reel-top-badges reel-top-badges-end">
                        <span className="reel-duration-tag">
                          <IconClock size={11} style={{ display: 'inline', marginRight: 4 }} />
                          {reel.duration}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Card Body */}
                  <div className="media-reel-body">
                    <h4
                      className="media-reel-heading"
                      title={reel.title}
                      onClick={() => openVideoModal(reel, false)}
                    >
                      {reel.title}
                    </h4>
                    <div className="media-reel-footer">
                      <button
                        type="button"
                        className="btn-reel-play-action"
                        onClick={() => openVideoModal(reel, false)}
                      >
                        <IconPlay size={14} />
                        <span>Watch Reel</span>
                      </button>
                      <a
                        href={reel.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-reel-external-ig"
                        title="View reel on Instagram"
                      >
                        <IconInstagram size={13} />
                        <span>Instagram</span>
                        <IconExternalLink size={11} />
                      </a>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

      </div>

      {/* Video Modal Preview */}
      {activeVideoModal && (
        <div
          className="media-modal-backdrop"
          onClick={closeVideoModal}
          role="dialog"
          aria-modal="true"
          aria-label={activeVideoModal.title}
        >
          <div
            className="media-modal-card"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="media-modal-close"
              onClick={closeVideoModal}
              aria-label="Close video preview"
            >
              <IconClose size={20} />
            </button>

            <div className="modal-video-stage">
              {isPlayingVideo && activeVideoModal.youtubeId ? (
                <iframe
                  className="modal-youtube-iframe"
                  src={`https://www.youtube-nocookie.com/embed/${activeVideoModal.youtubeId}?autoplay=1&rel=0`}
                  title={activeVideoModal.title}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                />
              ) : (
                <div
                  className="modal-video-backdrop"
                  style={{
                    background: activeVideoModal.image && !activeVideoModal.isVertical
                      ? `url(${activeVideoModal.image}) center/cover no-repeat`
                      : activeVideoModal.thumbnailGradient,
                    cursor: activeVideoModal.youtubeId ? 'pointer' : 'default'
                  }}
                  onClick={() => {
                    if (activeVideoModal.youtubeId) {
                      setIsPlayingVideo(true);
                    }
                  }}
                >
                  {activeVideoModal.image && activeVideoModal.isVertical && (
                    <div className="modal-stage-vertical-wrap">
                      <div
                        className="modal-stage-blur-bg"
                        style={{ backgroundImage: `url(${activeVideoModal.image})` }}
                      />
                      <img
                        src={activeVideoModal.image}
                        alt={activeVideoModal.title}
                        className="modal-stage-image-vertical"
                      />
                    </div>
                  )}
                  <div className={`modal-stage-lighting ${activeVideoModal.image ? 'has-poster-image' : ''}`} />
                  <div className="modal-stage-content">
                    {!activeVideoModal.image && (
                      <div className="modal-speaker-avatar-wrap">
                        <img
                          src={speakerMvrImg}
                          alt="Madurai V Ramakrishnan"
                          className="modal-speaker-avatar"
                        />
                      </div>
                    )}
                    <div className="modal-stage-play-badge">
                      <IconPlay size={28} />
                    </div>
                    {!activeVideoModal.image && (
                      <>
                        <h3 className="modal-video-title">{activeVideoModal.title}</h3>
                        {activeVideoModal.previewQuote && (
                          <p className="modal-video-quote">{activeVideoModal.previewQuote}</p>
                        )}
                      </>
                    )}
                    <span className="modal-video-event-tag">
                      {activeVideoModal.event} {activeVideoModal.duration ? `• ${activeVideoModal.duration}` : ''}
                      {activeVideoModal.youtubeId && ' • Click to Play Video'}
                    </span>
                  </div>
                </div>
              )}
            </div>

            <div className="modal-video-details">
              <div className="modal-details-header">
                <div>
                  <span className="modal-badge">{activeVideoModal.badge}</span>
                  <h4 className="modal-event-name">{activeVideoModal.event}</h4>
                </div>
                {(activeVideoModal.language || activeVideoModal.views) ? (
                  <div className="modal-stats">
                    {activeVideoModal.language ? (
                      <span className="modal-stat-pill">{activeVideoModal.language}</span>
                    ) : null}
                    {activeVideoModal.views ? (
                      <span className="modal-stat-pill">{activeVideoModal.views}</span>
                    ) : null}
                  </div>
                ) : null}
              </div>
              <p className="modal-video-desc">{activeVideoModal.description}</p>
              <div className="modal-actions-bar">
                {activeVideoModal.youtubeId && !isPlayingVideo && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{
                      background: '#cc0000',
                      borderColor: 'transparent',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px'
                    }}
                    onClick={() => setIsPlayingVideo(true)}
                  >
                    <IconPlay size={16} />
                    <span>Play Video Here</span>
                  </button>
                )}
                {activeVideoModal.url && (
                  <a
                    href={activeVideoModal.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-primary modal-platform-btn"
                    style={{
                      background: activeVideoModal.platform === 'youtube'
                        ? '#cc0000'
                        : activeVideoModal.platform === 'facebook'
                          ? '#1877f2'
                          : 'linear-gradient(45deg, #f09433 0%, #dc2743 50%, #bc1888 100%)',
                      borderColor: 'transparent',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px'
                    }}
                  >
                    {activeVideoModal.platform === 'youtube' ? (
                      <>
                        <IconYoutube size={16} />
                        <span>Watch on YouTube</span>
                        <IconExternalLink size={13} />
                      </>
                    ) : activeVideoModal.platform === 'facebook' ? (
                      <>
                        <IconFacebook size={16} />
                        <span>Watch on Facebook</span>
                        <IconExternalLink size={13} />
                      </>
                    ) : (
                      <>
                        <IconInstagram size={16} />
                        <span>View on Instagram</span>
                        <IconExternalLink size={13} />
                      </>
                    )}
                  </a>
                )}
                <a
                  href="#contact"
                  className="btn btn-navy"
                  onClick={closeVideoModal}
                >
                  Invite MVR to Deliver This Speech
                </a>
                <button
                  type="button"
                  className="btn btn-secondary-subtle"
                  onClick={closeVideoModal}
                >
                  Close Preview
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

    </section>
  );
};
