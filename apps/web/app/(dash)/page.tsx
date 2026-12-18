import { redirect } from 'next/navigation';

// Home is the Buy screen: it is what the counter uses most. What used to be the
// Today page lives under Reports.
export default function HomePage() {
  redirect('/store');
}
