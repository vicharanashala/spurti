# Achievement Card Design Guidelines

## GitHub Issue #216 — Improve Achievement Card Readability for External Audiences

## 1. Overview

The achievement card redesign improves the readability, clarity and professional appearance of Spurti achievement cards when shared on external platforms such as LinkedIn.

The redesigned cards help external audiences understand what a student has accomplished without requiring prior knowledge of the Spurti platform.

## 2. Objectives

* Communicate the student's actual accomplishment.
* Use simple and understandable achievement descriptions.
* Provide meaningful context for points, rankings and levels.
* Establish a consistent visual design across achievement types.
* Maintain QR verification, PNG downloads and LinkedIn sharing.
* Support different student profiles dynamically.
* Preserve existing backend achievement calculations.

## 3. Standard Achievement Card Structure

Every achievement card follows a consistent content hierarchy:

1. Vicharanashala branding.
2. Achievement Recognition heading.
3. Professional recognition seal.
4. Accomplishment headline.
5. Plain-English achievement description.
6. Achievement period.
7. Recipient name.
8. VLED Summership Internship.
9. IIT Ropar.
10. Supporting achievement metrics.
11. QR code and unique verification ID.

## 4. Achievement Content Guidelines

|Achievement category|Example headline|
|-|-|
|Overall performance|1st place in Overall Cohort Performance|
|Attendance|1st place in Internship Attendance|
|Poll|1st place in Poll Performance|
|Peer learning|2nd place in Peer Learning|
|Query|1st place in Query Contributions|
|Quiz|1st place in Quiz Performance|
|Level|Reached Lifetime Level 10|
|Legend|Legend Achievement|
|Attendance milestone|Internship Attendance Goal Completed|
|Sustained leadership|Sustained Leadership in Poll Performance|

Ranking positions, achievement periods and milestone details are derived from achievement data.

Quiz and peer-learning presentation support does not change existing award eligibility rules.

## 5. Visual Design Guidelines

### Colour palette

|Colour|Hexadecimal value|Purpose|
|-|-|-|
|Teal|#1f6f86|Achievement headings and emphasis|
|Gold|#b9862f|Recognition seal and decorative accents|
|Navy|#20323b|Recipient name and primary text|
|Dark ink|#22414f|Supporting information|
|Cream|#faf5ea|Recognition seal background|

### Typography

* Use Georgia or a serif font for prominent achievement headings.
* Use system sans-serif fonts for descriptions and supporting information.
* Give the recipient name strong visual prominence.
* Keep points and levels smaller than the achievement headline.
* Wrap longer headlines and descriptions to improve readability.

### Icons and visual elements

* Use a consistent circular recognition seal with a checkmark.
* Avoid game-like medal emojis in exported achievement cards.
* Maintain sufficient spacing between visual elements.
* Follow a professional, certificate-inspired recognition style.
* Do not represent achievement cards as official internship completion certificates.

## 6. Supporting Metrics

Internal metrics are presented using descriptive labels.

Examples:

* Weekly Poll Points: 350
* Peak Poll Points: 450
* Current Spurti Points: 2,350
* Lifetime Learning Level: 23

Weekly and sustained leadership points are distinguished from the student's current total points.

Existing point calculations, level calculations and leaderboard rules remain unchanged.

## 7. QR Verification

Each issued achievement retains its unique verification ID.

The QR code links to the corresponding achievement verification page.

The verification page displays the achievement status, recipient name, achievement title, programme, award date and verification ID.

Invalid verification codes display a not-found message.

No additional private student information is exposed through the verification API.

## 8. LinkedIn Sharing

The sharing caption includes:

* Achievement headline.
* Plain-English description.
* Programme and institution.
* Achievement period, where applicable.
* Verification link.
* Relevant hashtags.

Existing LinkedIn sharing and PNG download functionality are preserved.

## 9. Multi-Account Compatibility

Achievement cards are generated dynamically using the selected student's information and achievement data.

The implementation does not hardcode a particular student name, email address, points value, level or verification ID.

Two separate local demo profiles were tested to confirm that the appropriate recipient details, metrics and verification records are displayed.

## 10. Implementation Files

|File|Changes|
|-|-|
|client/src/shareCard.js|Achievement content, visual layout, supporting metrics and sharing captions|
|client/src/main.jsx|Verification page presentation|
|client/src/theme.css|Verification seal and ranking styles|
|docs/achievement-card-guidelines.md|Design guidelines and implementation documentation|

## 11. Testing and Validation

|Test|Result|
|-|-|
|Poll achievement card|Passed|
|Overall cohort achievement card|Passed|
|Attendance achievement card|Passed|
|Peer-learning achievement card|Passed|
|Level milestone card|Passed|
|Legend achievement card|Passed|
|Attendance goal card|Passed using synthetic test data|
|Query achievement card|Passed using synthetic test data|
|Quiz achievement card|Passed using synthetic test data|
|Sustained leadership card|Passed using synthetic test data|
|PNG download|Passed|
|Local multi-profile testing|Passed|
|Valid verification page|Passed|
|Invalid verification page|Passed|
|Sharing caption generation|Passed|
|LinkedIn navigation|Passed|
|Production build|Passed|

### Integrated repository validation

The original local implementation was tested across multiple achievement categories, including synthetic test cases.

After integration into the latest repository, the production build passed using the original dependency lockfiles.

Two local demo profiles were tested for personalised card generation, PNG downloads and valid verification pages. Invalid verification codes and sharing captions were also tested successfully.

Dark-mode switching and LinkedIn navigation were confirmed by the tester. Clipboard behaviour and dark-mode readability were not independently verified.

The existing duplicate moon icon build warning and npm dependency vulnerabilities remain outside the scope of issue #216.

## 12. Scope and Limitations

This implementation focuses on achievement card presentation and external readability.

The following existing functionality remains unchanged:

* Backend point calculations.
* Level calculations.
* Leaderboard ranking rules.
* Achievement eligibility and award generation.
* Verification API and privacy rules.

Testing was performed in a local development environment. Some achievement categories were tested using synthetic data.

Production Samagama authentication, public QR verification and deployed LinkedIn previews require validation in the actual deployment environment. No live LinkedIn post was published.

## 13. Conclusion

The redesigned Spurti achievement cards provide a consistent and professional presentation of student accomplishments.

The implementation improves external readability, provides clearer metric descriptions and maintains existing sharing and verification functionality without changing backend achievement calculations.
