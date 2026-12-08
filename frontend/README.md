# Whispr Chat - Frontend

[Whispr Chat](https://whispr-six.vercel.app/)

Welcome to Whispr Chat - a modern and intuitive chat application built using React.js, Framer Motion, and Material-UI.

## Description

Whispr Chat is a real-time messaging platform that allows users to connect, chat, and share with friends and family effortlessly. With a user-friendly interface and smooth animations powered by Framer Motion, the application provides a delightful chatting experience. The sleek design, developed using Material-UI, ensures a visually appealing and responsive layout across various devices.

## Features

- Real-time messaging with friends and groups.
- Seamless chat experience with smooth animations.
- User-friendly interface for easy navigation.
- Responsive design for optimal performance on any device.

## Installation

From the existing checkout, follow the [root development guide](../README.md#development) to start the API and install and run the React app. Set `REACT_APP_BACKEND_URL` to your API origin. Set `REACT_APP_WS_URL` only when WebSockets use a separate origin.

## Google sign-in

Create a Web application OAuth client in Google Cloud and add the frontend origin, such as `http://127.0.0.1:3000`, under Authorized JavaScript origins. Set the client ID as `REACT_APP_GOOGLE_OAUTH_CLIENT_ID` in the frontend and `GOOGLE_OAUTH_CLIENT_ID` in the backend, then rebuild the frontend and restart the API. The API needs HTTPS access to `www.googleapis.com` for Google's signing keys. Leave both settings blank to hide Google sign-in.

## Usage

1. Sign up or log in to your Whispr Chat account.
3. Start chatting and sharing messages instantly.

## Contributing

We welcome contributions from the community! To contribute to Whispr Chat - Frontend, follow these steps:

1. Fork the repository on GitHub.
2. Create a new branch from the main branch.
3. Make your desired changes and improvements.
4. Commit and push your changes to your forked repository.
5. Create a pull request to merge your changes into the main repository.

## Credits

Whispr Chat is created and maintained by [Nevin Raju](https://github.com/newwohh).
