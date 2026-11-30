package controllers

import com.gu.pandomainauth.PanDomainAuthSettingsRefresher
import play.api.libs.ws.WSClient
import play.api.mvc.{Action, AnyContent, BaseController, ControllerComponents}

class Login(
    override val controllerComponents: ControllerComponents,
    override val wsClient: WSClient,
    override val panDomainSettings: PanDomainAuthSettingsRefresher,
    override val host: String
) extends BaseController
    with PanDomainAuthActions {

  def oauthCallback: Action[AnyContent] = Action.async { implicit request =>
    processOAuthCallback()
  }

  def logout: Action[AnyContent] = Action { implicit request =>
    processLogout
  }
}
