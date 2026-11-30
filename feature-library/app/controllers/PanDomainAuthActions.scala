package controllers

import com.gu.pandomainauth.action.AuthActions
import com.gu.pandomainauth.model.AuthenticatedUser
import play.api.Logging

trait PanDomainAuthActions extends AuthActions with Logging {
  def host: String

  override def validateUser(authedUser: AuthenticatedUser): Boolean = {
    val isValid = authedUser.user.emailDomain == "guardian.co.uk" && authedUser.multiFactor
    if (!isValid) {
      logger.warn(s"User ${authedUser.user.email} failed validation")
    }
    isValid
  }

  override def authCallbackUrl: String = s"$host/oauthCallback"
}
